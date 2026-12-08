/**
 * STUDENT MESSAGES OVER WHATSAPP (messagingService.js)
 *
 * Two ways to send:
 *  - cloud: WhatsApp Cloud API with an approved template (business-initiated
 *    messages need a template). Used when WA_TOKEN, WA_PHONE_NUMBER_ID and the
 *    template name are set.
 *  - link:  a wa.me link with the text filled in; staff press it and send from
 *    the office phone. Used when no template is set up.
 *
 * Safety: real Cloud API sends happen only when NODE_ENV=production, or when
 * WA_ALLOW_DEV_SEND=true. Anywhere else the message is logged as "dry_run".
 *
 * Env (names only, values in .env):
 *   WA_WELCOME_TEMPLATE, WA_WELCOME_TEMPLATE_LANG   body {{1}} name {{2}} course {{3}} student ID {{4}} portal link
 *   WA_FEE_TEMPLATE, WA_FEE_TEMPLATE_LANG           body {{1}} name {{2}} amount {{3}} course {{4}} due text
 *   WA_BROADCAST_TEMPLATE, WA_BROADCAST_TEMPLATE_LANG  body {{1}} name {{2}} message
 *   WA_AUTO_WELCOME=false     turn off the automatic welcome on approval
 *   WA_AUTO_FEE_REMINDERS=true  daily reminder run at 10:00 IST (cloud only)
 *   PUBLIC_SITE_URL           website address used in messages (default https://codegurru.in)
 */
import { sendTemplate, isWhatsAppConfigured, toWhatsAppNumber } from './whatsappService.js';
import { MessageLog } from '../models/MessageLog.js';

const env = (k, d = '') => String(process.env[k] ?? d).trim();
export const siteUrl = () => env('PUBLIC_SITE_URL', 'https://codegurru.in').replace(/\/+$/, '');

const TEMPLATES = {
  welcome: () => ({ name: env('WA_WELCOME_TEMPLATE'), lang: env('WA_WELCOME_TEMPLATE_LANG', 'en') }),
  fee_reminder: () => ({ name: env('WA_FEE_TEMPLATE'), lang: env('WA_FEE_TEMPLATE_LANG', 'en') }),
  broadcast: () => ({ name: env('WA_BROADCAST_TEMPLATE'), lang: env('WA_BROADCAST_TEMPLATE_LANG', 'en') })
};

export const realSendAllowed = () => process.env.NODE_ENV === 'production' || env('WA_ALLOW_DEV_SEND') === 'true';
export const cloudReady = (kind) => isWhatsAppConfigured() && Boolean(TEMPLATES[kind]().name);

/** What staff see in the UI: how each kind of message will go out */
export const messagingStatus = () => ({
  apiConfigured: isWhatsAppConfigured(),
  realSend: realSendAllowed(),
  welcome: cloudReady('welcome') ? 'cloud' : 'link',
  fee_reminder: cloudReady('fee_reminder') ? 'cloud' : 'link',
  broadcast: cloudReady('broadcast') ? 'cloud' : 'link',
  autoWelcome: env('WA_AUTO_WELCOME', 'true') !== 'false' && cloudReady('welcome'),
  autoFeeReminders: env('WA_AUTO_FEE_REMINDERS') === 'true' && cloudReady('fee_reminder')
});

export const waLink = (phone, text) => {
  const to = toWhatsAppNumber(phone);
  return to ? `https://wa.me/${to}?text=${encodeURIComponent(text)}` : '';
};

const rupee = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
const dateText = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '');
const firstName = (n) => String(n || 'Student').trim().split(/\s+/)[0];

// ---- message texts (the link text; templates carry the same values) ----
export const welcomeParams = ({ name, courseName, studentId }) => [firstName(name), courseName, studentId || '-', `${siteUrl()}/my-batch`];
export const welcomeText = (p) => {
  const [n, course, id, link] = welcomeParams(p);
  return `Namaste ${n}! Welcome to Code Guru 🎉\nAapka admission *${course}* me confirm ho gaya hai.\nStudent ID: *${id}*\n\nApna batch, attendance, fees, ID card aur certificate yahan dekhein: ${link}\nLogin: apna mobile number + WhatsApp OTP.`;
};

export const dueText = (d) => (d.overdue > 0
  ? `overdue${d.nextDueDate ? ` (due ${dateText(d.nextDueDate)})` : ''}`
  : `due on ${dateText(d.nextDueDate)}`);
export const feeParams = (d) => [firstName(d.studentName), rupee(d.overdue > 0 ? d.overdue : d.nextDueAmount || d.balance), d.courseName, dueText(d)];
export const feeText = (d) => {
  const [n, amount, course, due] = feeParams(d);
  return `Namaste ${n}, Code Guru se fee reminder 🙏\n*${course}* ki fee ${amount} ${due} hai.\nOffice me ya UPI se jama karein; receipt aapke My Batch page par aa jayegi: ${siteUrl()}/my-batch\nAgar jama kar di hai to is message ko ignore karein.`;
};

export const broadcastText = (name, message) => `Namaste ${firstName(name)},\n${message}\n\n- Code Guru`;

/**
 * Send one message (or prepare its link) and log it.
 * @returns {{status, channel, link?, error?, logId}}
 */
export async function deliver({ kind, phone, name, params, text, meta = {} }) {
  const base = {
    kind, phone: toWhatsAppNumber(phone), name: name || '', text: String(text || '').slice(0, 1500),
    branchCode: meta.branchCode || '', studentRef: meta.studentRef || null, admissionId: meta.admissionId || null,
    leadId: meta.leadId || null, batchKey: meta.batchKey || '', auto: Boolean(meta.auto),
    byName: meta.byName || '', byId: meta.byId || null
  };
  if (!base.phone) {
    const log = await MessageLog.create({ ...base, channel: 'link', status: 'failed', error: 'No valid mobile number' });
    return { status: 'failed', channel: 'link', error: 'No valid mobile number', logId: log._id };
  }

  if (cloudReady(kind)) {
    const t = TEMPLATES[kind]();
    if (!realSendAllowed()) {
      const log = await MessageLog.create({ ...base, channel: 'cloud', status: 'dry_run', template: t.name });
      return { status: 'dry_run', channel: 'cloud', link: waLink(phone, text), logId: log._id };
    }
    const components = [{ type: 'body', parameters: params.map((v) => ({ type: 'text', text: String(v ?? '').slice(0, 1000) || '-' })) }];
    const r = await sendTemplate(phone, t.name, t.lang, components);
    const log = await MessageLog.create({
      ...base, channel: 'cloud', template: t.name, status: r.success ? 'sent' : 'failed',
      messageId: r.messageId || '', error: r.success ? '' : String(r.error || 'failed').slice(0, 300)
    });
    return { status: r.success ? 'sent' : 'failed', channel: 'cloud', error: r.error, logId: log._id, link: r.success ? undefined : waLink(phone, text) };
  }

  if (meta.auto) return { status: 'skipped', channel: 'link' }; // the server never "sends" a link on its own
  const log = await MessageLog.create({ ...base, channel: 'link', status: 'link' });
  return { status: 'link', channel: 'link', link: waLink(phone, text), logId: log._id };
}

/** Admission welcome; auto=true only sends through the Cloud API and only once */
export async function sendWelcome({ admission, student, by = null, auto = false }) {
  if (auto) {
    if (!messagingStatus().autoWelcome) return { status: 'skipped' };
    const done = await MessageLog.exists({ kind: 'welcome', admissionId: admission._id, status: { $in: ['sent', 'dry_run'] } });
    if (done) return { status: 'skipped' };
  }
  const p = { name: student?.name || admission.studentName, courseName: admission.courseName, studentId: admission.studentId || student?.studentId };
  return deliver({
    kind: 'welcome',
    phone: student?.phone || admission.phone,
    name: p.name,
    params: welcomeParams(p),
    text: welcomeText(p),
    meta: { branchCode: admission.branchCode, studentRef: admission.studentRef, admissionId: admission._id, auto, byName: by?.name || '', byId: by?._id || null }
  });
}

export async function sendFeeReminder({ due, by = null, auto = false }) {
  return deliver({
    kind: 'fee_reminder',
    phone: due.phone,
    name: due.studentName,
    params: feeParams(due),
    text: feeText(due),
    meta: { branchCode: due.branchCode, studentRef: due.studentRef, admissionId: due.admissionId, auto, byName: by?.name || '', byId: by?._id || null }
  });
}
