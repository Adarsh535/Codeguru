/**
 * ============================================================================
 * CONTROLLER: WHATSAPP MESSAGES (messagingController.js)
 * ============================================================================
 * GET  /api/admin/messages/status                 how each message type goes out
 * POST /api/admin/messages/welcome/:admissionId   admission welcome   (admissions:edit)
 * GET  /api/admin/messages/fee-reminders          who needs a reminder (finance:view)
 * POST /api/admin/messages/fee-reminders          send reminders      (finance:edit)
 * GET  /api/admin/messages/log?kind=              what went out       (per module)
 * POST /api/admin/messages/broadcast/preview      recipients for a broadcast
 * POST /api/admin/messages/broadcast              send a broadcast    (leads:edit / students:edit)
 * See services/messagingService.js for cloud vs link and the dev safety switch.
 */
import mongoose from 'mongoose';
import { Admission, Batch } from '../../models/Academic.js';
import { Student, STUDENT_STATUSES } from '../../models/Student.js';
import { Lead } from '../../models/Lead.js';
import { MessageLog } from '../../models/MessageLog.js';
import { can } from '../../services/accessService.js';
import { scope, fail, isId, istToday, canSeeBranch, searchRegex, staffName } from '../../services/opsHelpers.js';
import { recordAuditLog } from '../../services/auditService.js';
import { loadDues } from './financeController.js';
import { isTeacherScoped, teacherStudentIds, canUseBatch } from '../../services/teacherScope.js';
import {
  messagingStatus, sendWelcome, sendFeeReminder, deliver, broadcastText, realSendAllowed, cloudReady
} from '../../services/messagingService.js';

const DAY = 24 * 3600 * 1000;
const RECENT_DAYS = 3;          // no second fee reminder within 3 days unless forced
const DUE_SOON_DAYS = 3;        // remind when an installment is due within 3 days
const MAX_BROADCAST = 300;

const by = (req) => ({ name: staffName(req), _id: req.admin?._id || null });
const mask = (p) => { const s = String(p || '').replace(/\D/g, '').slice(-10); return s.length === 10 ? `${s.slice(0, 2)}XXXXXX${s.slice(8)}` : ''; };

export const getMessagingStatus = (req, res) => res.json({ success: true, data: messagingStatus() });

// ---------------------------------------------------------------------------
// WELCOME
// ---------------------------------------------------------------------------
export const sendAdmissionWelcome = async (req, res) => {
  try {
    if (!isId(req.params.admissionId)) return fail(res, 404, 'Admission not found');
    const admission = await Admission.findById(req.params.admissionId).lean();
    if (!admission || !canSeeBranch(req, admission.branchCode)) return fail(res, 404, 'Admission not found');
    if (admission.status !== 'approved') return fail(res, 409, 'Send the welcome after the admission is approved');
    const student = await Student.findById(admission.studentRef).select('name phone studentId').lean();
    const r = await sendWelcome({ admission, student, by: by(req) });
    if (r.status === 'sent' || r.status === 'dry_run') {
      await recordAuditLog({ action: 'WHATSAPP_SEND', admin: req.admin, targetType: 'Admission', targetId: admission.admissionNo, details: { kind: 'welcome', status: r.status }, req }).catch(() => {});
    }
    return res.json({ success: r.status !== 'failed', message: messageFor(r), data: r });
  } catch (error) {
    console.error('[sendAdmissionWelcome Error]:', error.message);
    return fail(res, 500, 'Could not send the welcome message');
  }
};

const messageFor = (r) => ({
  sent: 'Sent on WhatsApp',
  dry_run: 'Test mode: logged, nothing was sent (server is not in production)',
  link: 'Opening WhatsApp with the message ready. Press send there.',
  failed: `Could not send: ${r.error || 'unknown error'}`,
  skipped: 'Skipped'
}[r.status] || r.status);

// ---------------------------------------------------------------------------
// FEE REMINDERS
// ---------------------------------------------------------------------------
const reminderCandidates = async (req) => {
  const today = istToday();
  const soon = new Date(new Date(`${today}T00:00:00+05:30`).getTime() + (DUE_SOON_DAYS + 1) * DAY);
  const dues = (await loadDues(req)).filter((d) => d.balance > 0 && !d.isFree && (d.overdue > 0 || (d.nextDueDate && new Date(d.nextDueDate) < soon)));
  const ids = dues.map((d) => d.admissionId);
  const last = ids.length
    ? await MessageLog.aggregate([
      { $match: { kind: 'fee_reminder', admissionId: { $in: ids }, status: { $in: ['sent', 'dry_run', 'link'] } } },
      { $group: { _id: '$admissionId', at: { $max: '$createdAt' }, n: { $sum: 1 } } }
    ])
    : [];
  const lastOf = new Map(last.map((l) => [String(l._id), l]));
  return dues.map((d) => {
    const l = lastOf.get(String(d.admissionId));
    return { ...d, lastReminderAt: l?.at || null, remindersSent: l?.n || 0, recent: Boolean(l && Date.now() - new Date(l.at).getTime() < RECENT_DAYS * DAY) };
  }).sort((a, b) => (b.overdue - a.overdue) || (new Date(a.nextDueDate || 0) - new Date(b.nextDueDate || 0)));
};

export const listFeeReminders = async (req, res) => {
  try {
    const rows = await reminderCandidates(req);
    return res.json({
      success: true,
      data: rows.map((d) => ({
        admissionId: d.admissionId, admissionNo: d.admissionNo, studentId: d.studentId, studentName: d.studentName,
        phone: d.phone, courseName: d.courseName, branchCode: d.branchCode, balance: d.balance, overdue: d.overdue,
        nextDueDate: d.nextDueDate, nextDueAmount: d.nextDueAmount, lastReminderAt: d.lastReminderAt,
        remindersSent: d.remindersSent, recent: d.recent
      })),
      status: messagingStatus()
    });
  } catch (error) {
    console.error('[listFeeReminders Error]:', error.message);
    return fail(res, 500, 'Could not load fee reminders');
  }
};

export const sendFeeReminders = async (req, res) => {
  try {
    const ids = Array.isArray(req.body?.admissionIds) ? req.body.admissionIds.filter(isId).slice(0, 100) : [];
    if (!ids.length) return fail(res, 400, 'Pick at least one student');
    const force = req.body?.force === true;
    const rows = await reminderCandidates(req); // re-checked here: only dues in the caller's branch
    const byId = new Map(rows.map((d) => [String(d.admissionId), d]));
    const results = [];
    for (const id of ids) {
      const d = byId.get(String(id));
      if (!d) { results.push({ admissionId: id, status: 'skipped', reason: 'No fee due now' }); continue; }
      if (d.recent && !force) { results.push({ admissionId: id, name: d.studentName, status: 'skipped', reason: `Reminded in the last ${RECENT_DAYS} days` }); continue; }
      const r = await sendFeeReminder({ due: d, by: by(req) });
      results.push({ admissionId: id, name: d.studentName, ...r, logId: undefined });
    }
    const count = (s) => results.filter((r) => r.status === s).length;
    if (count('sent') || count('dry_run')) {
      await recordAuditLog({ action: 'WHATSAPP_SEND', admin: req.admin, targetType: 'Finance', targetId: null, details: { kind: 'fee_reminder', sent: count('sent'), dryRun: count('dry_run'), links: count('link') }, req }).catch(() => {});
    }
    return res.json({
      success: true,
      message: [count('sent') && `${count('sent')} sent`, count('dry_run') && `${count('dry_run')} test (not sent)`, count('link') && `${count('link')} ready to send from WhatsApp`, count('skipped') && `${count('skipped')} skipped`, count('failed') && `${count('failed')} failed`].filter(Boolean).join(' · '),
      data: results
    });
  } catch (error) {
    console.error('[sendFeeReminders Error]:', error.message);
    return fail(res, 500, 'Could not send reminders');
  }
};

// ---------------------------------------------------------------------------
// LOG
// ---------------------------------------------------------------------------
const KIND_MODULE = { welcome: 'admissions', fee_reminder: 'finance', fee_receipt: 'finance', broadcast: 'leads' };

export const getMessageLog = async (req, res) => {
  try {
    const kinds = Object.keys(KIND_MODULE).filter((k) => can(req.access, KIND_MODULE[k], 'view') || (k === 'broadcast' && can(req.access, 'students', 'view')));
    // kind=welcome or kind=welcome,fee_receipt (comma-separated) to fetch more than one
    const requested = req.query.kind ? String(req.query.kind).split(',').map((s) => s.trim()).filter(Boolean) : [];
    const kind = requested.length ? kinds.filter((k) => requested.includes(k)) : kinds;
    if (!kind.length) return res.json({ success: true, data: [] });
    const filter = { ...scope(req), kind: { $in: kind } };
    // broadcasts: lead ones need leads:view; teachers see only messages to their own students
    if (kind.includes('broadcast') && !can(req.access, 'leads', 'view')) {
      const own = isTeacherScoped(req) ? { studentRef: { $in: await teacherStudentIds(req) } } : { studentRef: { $ne: null } };
      filter.$or = [{ kind: { $ne: 'broadcast' } }, { kind: 'broadcast', ...own }];
    }
    if (isId(req.query.admissionId)) filter.admissionId = new mongoose.Types.ObjectId(req.query.admissionId);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 500);
    const rows = await MessageLog.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
    return res.json({
      success: true,
      data: rows.map((m) => ({
        id: m._id, kind: m.kind, channel: m.channel, status: m.status, name: m.name, phone: mask(m.phone),
        email: m.email || '', text: m.text, error: m.error, auto: m.auto, byName: m.byName, at: m.createdAt, batchKey: m.batchKey
      }))
    });
  } catch (error) {
    console.error('[getMessageLog Error]:', error.message);
    return fail(res, 500, 'Could not load the message log');
  }
};

// ---------------------------------------------------------------------------
// BROADCAST (leads or students)
// ---------------------------------------------------------------------------
const audienceRight = (req, audience, action) => can(req.access, audience === 'students' ? 'students' : 'leads', action);

const recipients = async (req, audience, f = {}) => {
  if (audience === 'students') {
    const filter = { ...scope(req) };
    if (f.status && STUDENT_STATUSES.includes(f.status)) filter.status = f.status;
    if (isTeacherScoped(req)) {
      if (f.batchId && (!isId(f.batchId) || !(await canUseBatch(req, f.batchId)))) return [];
      filter._id = { $in: await teacherStudentIds(req) };
    }
    if (isId(f.batchId)) {
      const batch = await Batch.findById(f.batchId).select('students branchCode').lean();
      if (!batch || !canSeeBranch(req, batch.branchCode)) return [];
      filter._id = { $in: batch.students || [] };
    }
    const rows = await Student.find(filter).select('name phone branchCode').limit(MAX_BROADCAST + 1).lean();
    return rows.map((s) => ({ id: s._id, name: s.name, phone: s.phone, branchCode: s.branchCode || '', kind: 'student' }));
  }
  const filter = { ...scope(req) };
  if (['New', 'Contacted', 'In Progress', 'Enrolled'].includes(f.status)) filter.status = f.status;
  if (f.course) filter.course = searchRegex(String(f.course).slice(0, 60));
  if (f.city) filter.city = searchRegex(String(f.city).slice(0, 60));
  const from = /^\d{4}-\d{2}-\d{2}$/.test(f.from || '') ? new Date(`${f.from}T00:00:00+05:30`) : null;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(f.to || '') ? new Date(new Date(`${f.to}T00:00:00+05:30`).getTime() + DAY) : null;
  if (from || to) filter.createdAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lt: to } : {}) };
  const rows = await Lead.find(filter).sort({ createdAt: -1 }).select('name phone branchCode').limit(MAX_BROADCAST + 1).lean();
  return rows.map((l) => ({ id: l._id, name: l.name, phone: l.phone, branchCode: l.branchCode || '', kind: 'lead' }));
};

const uniquePhones = (list) => {
  const seen = new Set();
  return list.filter((r) => {
    const p = String(r.phone || '').replace(/\D/g, '').slice(-10);
    if (p.length !== 10 || seen.has(p)) return false;
    seen.add(p);
    return true;
  });
};

export const previewBroadcast = async (req, res) => {
  try {
    const audience = req.body?.audience === 'students' ? 'students' : 'leads';
    if (!audienceRight(req, audience, 'view')) return fail(res, 403, 'You cannot see this list');
    const all = await recipients(req, audience, req.body?.filters || {});
    const list = uniquePhones(all);
    return res.json({
      success: true,
      data: {
        count: Math.min(list.length, MAX_BROADCAST),
        tooMany: list.length > MAX_BROADCAST,
        withoutPhone: all.length - list.length,
        sample: list.slice(0, 8).map((r) => ({ name: r.name, phone: mask(r.phone) })),
        channel: cloudReady('broadcast') ? 'cloud' : 'link',
        realSend: realSendAllowed(),
        max: MAX_BROADCAST
      }
    });
  } catch (error) {
    console.error('[previewBroadcast Error]:', error.message);
    return fail(res, 500, 'Could not build the list');
  }
};

export const sendBroadcast = async (req, res) => {
  try {
    const audience = req.body?.audience === 'students' ? 'students' : 'leads';
    if (!audienceRight(req, audience, 'edit')) return fail(res, 403, 'You cannot message this list');
    const message = String(req.body?.message || '').replace(/\r/g, '').trim();
    if (message.length < 5) return fail(res, 400, 'Write the message (at least 5 characters)');
    if (message.length > 900) return fail(res, 400, 'Message is too long (900 characters max)');
    const list = uniquePhones(await recipients(req, audience, req.body?.filters || {}));
    if (!list.length) return fail(res, 400, 'Nobody with a mobile number matches these filters');
    if (list.length > MAX_BROADCAST) return fail(res, 400, `More than ${MAX_BROADCAST} people match. Narrow the filters.`);

    const batchKey = `bc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const results = [];
    for (const r of list) {
      const personal = message.replace(/\{\{\s*name\s*\}\}/gi, String(r.name || '').trim().split(/\s+/)[0] || 'there');
      const out = await deliver({
        kind: 'broadcast',
        phone: r.phone,
        name: r.name,
        params: [String(r.name || '').trim().split(/\s+/)[0] || 'there', personal],
        text: broadcastText(r.name, personal),
        meta: { branchCode: r.branchCode, studentRef: r.kind === 'student' ? r.id : null, leadId: r.kind === 'lead' ? r.id : null, batchKey, byName: staffName(req), byId: req.admin?._id }
      });
      results.push({ name: r.name, phone: mask(r.phone), status: out.status, link: out.link, error: out.error });
      if (out.channel === 'cloud' && out.status === 'sent') await new Promise((ok) => setTimeout(ok, 120)); // gentle pace for the API
    }
    const count = (s) => results.filter((x) => x.status === s).length;
    await recordAuditLog({
      action: 'WHATSAPP_BROADCAST', admin: req.admin, targetType: audience === 'students' ? 'Student' : 'Lead', targetId: batchKey,
      details: { audience, recipients: list.length, sent: count('sent'), dryRun: count('dry_run'), links: count('link'), failed: count('failed'), filters: req.body?.filters || {} }, req
    }).catch(() => {});
    return res.json({
      success: true,
      message: [count('sent') && `${count('sent')} sent`, count('dry_run') && `${count('dry_run')} test (not sent)`, count('link') && `${count('link')} ready to send from WhatsApp`, count('failed') && `${count('failed')} failed`].filter(Boolean).join(' · '),
      data: { batchKey, results }
    });
  } catch (error) {
    console.error('[sendBroadcast Error]:', error.message);
    return fail(res, 500, 'Could not send the broadcast');
  }
};

// ---------------------------------------------------------------------------
// AUTO FEE REMINDERS (opt-in: WA_AUTO_FEE_REMINDERS=true, Cloud API template, production)
// Once a day after 10:00 IST; same 3-day gap as manual reminders.
// ---------------------------------------------------------------------------
let autoTimer = null;
let lastAutoDay = '';

export const runAutoFeeReminders = async () => {
  const st = messagingStatus();
  if (!st.autoFeeReminders || !realSendAllowed()) return { ran: false };
  const today = istToday();
  const hourIst = new Date(Date.now() + 5.5 * 3600e3).getUTCHours();
  if (hourIst < 10 || lastAutoDay === today) return { ran: false };
  const startOfDay = new Date(`${today}T00:00:00+05:30`);
  if (await MessageLog.exists({ kind: 'fee_reminder', auto: true, createdAt: { $gte: startOfDay } })) { lastAutoDay = today; return { ran: false }; }
  lastAutoDay = today;
  const rows = await reminderCandidates({ access: { isOwner: true } });
  let sent = 0;
  for (const d of rows) {
    if (d.recent) continue;
    const r = await sendFeeReminder({ due: d, auto: true });
    if (r.status === 'sent') sent++;
    await new Promise((ok) => setTimeout(ok, 150));
  }
  console.log(`[WhatsApp] auto fee reminders ${today}: ${sent} sent`);
  return { ran: true, sent };
};

export const startAutoFeeReminders = () => {
  if (autoTimer) return;
  autoTimer = setInterval(() => { runAutoFeeReminders().catch((e) => console.error('[auto fee reminders Error]:', e.message)); }, 30 * 60 * 1000);
  autoTimer.unref?.();
};
