/**
 * ============================================================================
 * SERVICE: TELEGRAM BOT NOTIFICATIONS (telegramService.js)
 * ============================================================================
 * Sends lead alerts to a Telegram chat via the Bot API as a plain-text
 * message (no extra HTTP dependency — raw fetch calls to api.telegram.org).
 *
 * Env:
 *   TELEGRAM_BOT_TOKEN   Bot token from @BotFather (/newbot)
 *   TELEGRAM_CHAT_ID     Chat/group id to post into (message the bot once,
 *                        then open https://api.telegram.org/bot<token>/getUpdates
 *                        to read back the chat id)
 *
 * "Follow karunga" button: every lead message carries an inline button below
 * it. When someone in the group taps it, startTelegramPolling() (long-polls
 * getUpdates) edits that same message — a "Follow:" line with their Telegram
 * name is added and the button is removed — so only the first tap gets to
 * claim it. A claim also moves the lead's own status to "In Progress" in the
 * database (New/Contacted only — never backward out of Enrolled), which the
 * admin panel picks up normally since it just reads the same Lead document.
 * Nothing here touches the admin panel's own code.
 *
 * Caveat: which lines belong to which message is kept in an in-memory Map
 * (cardsById below), not in Telegram or the database. If the backend process
 * restarts between a message being sent and someone tapping its button, that
 * tap gets a graceful "card expired" answer instead of a broken edit. Fine
 * for a cosmetic group-visibility feature; a long-running production process
 * keeps working normally.
 */

import { Lead } from '../models/Lead.js';

const BASE = 'https://api.telegram.org';

const config = () => ({
  token: (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
  chatId: (process.env.TELEGRAM_CHAT_ID || '').trim()
});

export const isTelegramConfigured = () => {
  const c = config();
  return Boolean(c.token && c.chatId);
};

const claimKeyboard = (leadId) => ({
  inline_keyboard: [[{ text: '🔴 Mai Follow Karunga', callback_data: `claim:${String(leadId || '').slice(0, 50)}` }]]
});

// Telegram renders inline-keyboard buttons in its own fixed theme colour —
// a bot can never recolour a button's background (same limit as the bubble
// itself). The closest stand-in: a red/green dot in the button text and in
// the message's own follow-status line below, swapped on claim.
const FOLLOW_PENDING_LINE = '🔴 Follow Status: Pending';
const FOLLOW_DONE_LINE = '✅ Follow Status: Followed';

/** @returns {Promise<{success: boolean, messageId?: number, error?: string}>} */
export async function sendTelegramMessage(text, replyMarkup) {
  const c = config();
  if (!c.token || !c.chatId) return { success: false, error: 'Telegram is not configured' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`${BASE}/bot${c.token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: c.chatId,
        text: String(text || '').slice(0, 4000),
        disable_web_page_preview: true,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {})
      }),
      signal: controller.signal
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      console.error(`[Telegram] send failed (${res.status}) ${data.description || ''}`);
      return { success: false, error: data.description || `HTTP ${res.status}` };
    }
    return { success: true, messageId: data.result?.message_id };
  } catch (error) {
    console.error('[Telegram] request error:', error.name === 'AbortError' ? 'timeout' : error.message);
    return { success: false, error: error.name === 'AbortError' ? 'timeout' : error.message };
  } finally {
    clearTimeout(timer);
  }
}

async function editTelegramMessageText(chatId, messageId, text, replyMarkup) {
  const c = config();
  if (!c.token) return;
  try {
    await fetch(`${BASE}/bot${c.token}/editMessageText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        message_id: messageId,
        text: String(text || '').slice(0, 4000),
        disable_web_page_preview: true,
        reply_markup: replyMarkup || { inline_keyboard: [] }
      })
    });
  } catch (error) {
    console.error('[Telegram] editMessageText error:', error.message);
  }
}

async function answerCallbackQuery(id, text) {
  const c = config();
  if (!c.token) return;
  try {
    await fetch(`${BASE}/bot${c.token}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ callback_query_id: id, text: String(text || '').slice(0, 200) })
    });
  } catch (error) {
    console.error('[Telegram] answerCallbackQuery error:', error.message);
  }
}

// chatId:messageId -> { title, lines, leadId } — lets a button tap re-edit
// the same message. See the "Caveat" note at the top of this file.
const cardsById = new Map();

async function postLeadCard(title, lines, leadId) {
  if (!isTelegramConfigured()) return;
  const text = [title, FOLLOW_PENDING_LINE, '', ...lines].join('\n');
  const result = await sendTelegramMessage(text, claimKeyboard(leadId));
  if (result.success) {
    const c = config();
    cardsById.set(`${c.chatId}:${result.messageId}`, { title, lines, leadId });
  }
}

function formatLocation(lead) {
  const parts = [lead?.city, lead?.state].filter(Boolean);
  const place = parts.length ? parts.join(', ') : (lead?.location || 'N/A');
  const source = lead?.location_source && lead.location_source !== 'unknown' ? ` (${String(lead.location_source).toUpperCase()})` : '';
  return place + source;
}

function formatWhen(d) {
  const dt = new Date(d);
  if (!d || Number.isNaN(dt.getTime())) return 'N/A';
  return dt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Every field the admin's Lead Inquiries table shows for this lead. */
function baseLeadLines(lead) {
  const lines = [
    `Name: ${lead?.name || 'N/A'}`,
    `Phone: ${lead?.phone || 'N/A'}`,
    `Email: ${lead?.email || 'N/A'}`,
    `Location: ${formatLocation(lead)}`,
    `Course: ${lead?.course || 'N/A'}`,
    `Status: ${lead?.status || 'N/A'}`
  ];
  if (lead?.notes) lines.push(`Remarks: ${String(lead.notes).slice(0, 150)}`);
  lines.push(`Date: ${formatWhen(lead?.createdAt)}`);
  lines.push(`Lead ID: ${lead?.leadId || 'N/A'}`);
  return lines;
}

/** Fire-and-forget: posts a "new lead" message, never throws. */
export function notifyNewLeadOnTelegram(lead) {
  postLeadCard('🆕 NEW LEAD — Code Guru', baseLeadLines(lead), lead?.leadId).catch(() => {});
}

/**
 * Fire-and-forget: posts a "lead status / follow-up" message, never throws.
 * Only called when something a counsellor/caller did actually changed (status
 * moved, or a call result was logged) — never on a plain note edit.
 */
export function notifyLeadUpdateOnTelegram(lead, { fromStatus, toStatus, resultLabel, note, followUpAt, byName } = {}) {
  const lines = baseLeadLines(lead);
  if (fromStatus && toStatus && fromStatus !== toStatus) lines.push(`Status change: ${fromStatus} -> ${toStatus}`);
  if (resultLabel) lines.push(`Call result: ${resultLabel}`);
  if (note) lines.push(`Call note: ${note.slice(0, 150)}`);
  if (followUpAt) {
    const d = new Date(followUpAt);
    if (!Number.isNaN(d.getTime())) lines.push(`Next follow-up: ${formatWhen(followUpAt)}`);
  }
  lines.push(`Updated by: ${byName || 'Staff'}`);
  postLeadCard('🔔 LEAD UPDATE — Code Guru', lines, lead?.leadId).catch(() => {});
}

function displayNameFor(from) {
  const full = [from?.first_name, from?.last_name].filter(Boolean).join(' ').trim();
  return full || (from?.username ? `@${from.username}` : 'Someone');
}

/**
 * Marks the lead "In Progress" when someone claims it on Telegram — but only
 * moves it forward (New/Contacted -> In Progress), never backward out of
 * Enrolled. Returns the new status, or null if nothing changed.
 */
async function markLeadInProgress(leadId) {
  if (!leadId) return null;
  try {
    const updated = await Lead.findOneAndUpdate(
      { leadId, status: { $in: ['New', 'Contacted'] } },
      { status: 'In Progress' },
      { new: true }
    );
    return updated ? updated.status : null;
  } catch (error) {
    console.error('[Telegram] markLeadInProgress error:', error.message);
    return null;
  }
}

async function handleCallbackQuery(cb) {
  const data = cb?.data || '';
  if (!data.startsWith('claim:')) return;
  const msg = cb.message;
  if (!msg) return;

  const key = `${msg.chat.id}:${msg.message_id}`;
  const card = cardsById.get(key);
  if (!card) {
    await answerCallbackQuery(cb.id, 'Yeh card expire ho chuka hai (server restart hua tha)');
    return;
  }

  // Claim the card right away so a second tap, while the DB/edit below are
  // still in flight, gets "expired" instead of double-processing.
  cardsById.delete(key);
  const name = displayNameFor(cb.from);

  // Acknowledge the tap instantly instead of making the user wait on the DB
  // write and the Telegram message edit — those finish a moment later in the
  // background, and the edited message itself shows the final status.
  answerCallbackQuery(cb.id, `✅ ${name} ne follow kar li`).catch(() => {});

  const newStatus = await markLeadInProgress(card.leadId);
  const newLines = card.lines.map((line) => (newStatus && line.startsWith('Status: ') ? `Status: ${newStatus}` : line));
  newLines.push(`Follow: ${name}`);

  const text = [card.title, FOLLOW_DONE_LINE, '', ...newLines].join('\n');
  await editTelegramMessageText(msg.chat.id, msg.message_id, text, { inline_keyboard: [] });
}

let pollingStarted = false;

/**
 * Starts a long-poll loop against getUpdates to catch "Follow karunga" button
 * taps. Safe to call once at server startup; does nothing if Telegram isn't
 * configured. Never throws — on any error it backs off a few seconds and
 * retries, forever, for as long as the server process runs.
 */
export function startTelegramPolling() {
  if (pollingStarted || !isTelegramConfigured()) return;
  pollingStarted = true;

  let offset = 0;
  const c = config();

  (async function loop() {
    for (;;) {
      try {
        const res = await fetch(
          `${BASE}/bot${c.token}/getUpdates?timeout=25&offset=${offset}&allowed_updates=${encodeURIComponent(JSON.stringify(['callback_query']))}`
        );
        const data = await res.json().catch(() => ({}));
        if (data.ok && Array.isArray(data.result)) {
          for (const update of data.result) {
            offset = update.update_id + 1;
            if (update.callback_query) {
              await handleCallbackQuery(update.callback_query).catch(() => {});
            }
          }
        } else if (!data.ok) {
          await new Promise((r) => setTimeout(r, 3000));
        }
      } catch (error) {
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  })();
}
