/**
 * STUDENT EMAILS (emailService.js)
 *
 * Two emails, both fire-and-forget (never blocks or fails the caller, never
 * sent twice for the same admission/payment):
 *   - admission welcome  → sent once an admission is approved
 *   - fee receipt        → sent once a fee payment is recorded
 *
 * Safety: a real SMTP send happens only when NODE_ENV=production, or when
 * EMAIL_ALLOW_DEV_SEND=true (same rule as the WhatsApp service). Anywhere
 * else the email is logged as "dry_run" and nothing leaves the server — so
 * running this against the test database on a dev machine never emails a
 * real person by accident.
 *
 * Env (names only, values in .env):
 *   SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS   the mailbox to send from
 *   SMTP_FROM                "Code Guru" <noreply@codegurru.in> (default: SMTP_USER)
 *   EMAIL_ALLOW_DEV_SEND=true   send for real outside production too (local testing)
 *   PUBLIC_SITE_URL          website address used in the emails (default https://codegurru.in)
 */
import nodemailer from 'nodemailer';
import { MessageLog } from '../models/MessageLog.js';
import { Branch } from '../models/Branch.js';

const env = (k, d = '') => String(process.env[k] ?? d).trim();
const siteUrl = () => env('PUBLIC_SITE_URL', 'https://codegurru.in').replace(/\/+$/, '');

export const isEmailConfigured = () => Boolean(env('SMTP_HOST') && env('SMTP_USER') && env('SMTP_PASS'));
export const realSendAllowed = () => process.env.NODE_ENV === 'production' || env('EMAIL_ALLOW_DEV_SEND') === 'true';

let transporter = null;
const getTransporter = () => {
  if (transporter) return transporter;
  const port = Number(env('SMTP_PORT', '587')) || 587;
  transporter = nodemailer.createTransport({
    host: env('SMTP_HOST'),
    port,
    secure: env('SMTP_SECURE', port === 465 ? 'true' : 'false') === 'true',
    auth: { user: env('SMTP_USER'), pass: env('SMTP_PASS') }
  });
  return transporter;
};

/** Sends one email. Never throws — always resolves with { success, error? }. */
async function sendRawEmail({ to, subject, html }) {
  if (!to) return { success: false, error: 'No email address on file' };
  if (!isEmailConfigured()) return { success: false, error: 'not_configured' };
  if (!realSendAllowed()) return { success: false, error: 'dry_run' };
  try {
    const info = await getTransporter().sendMail({
      from: env('SMTP_FROM', env('SMTP_USER')),
      to,
      subject,
      html
    });
    return { success: true, messageId: info.messageId || '' };
  } catch (error) {
    return { success: false, error: String(error.message || error).slice(0, 300) };
  }
}

const branchCache = new Map();
async function branchFor(branchCode) {
  const code = String(branchCode || '').toUpperCase();
  if (!code) return null;
  if (branchCache.has(code)) return branchCache.get(code);
  const b = await Branch.findOne({ code }).select('title address city phone email').lean();
  branchCache.set(code, b);
  setTimeout(() => branchCache.delete(code), 5 * 60 * 1000).unref?.();
  return b;
}

const firstName = (n) => String(n || 'Student').trim().split(/\s+/)[0];
const rupee = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
const dateText = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '');

// ---------------------------------------------------------------------------
// LOOK & FEEL — one branded shell both emails use (navy header, orange accent,
// matching the ID cards and the rest of the student-facing material).
// ---------------------------------------------------------------------------
const shell = (preheader, bodyHtml, branch) => `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:'Segoe UI',Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 16px;">
<tr><td align="center">
<table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 8px 28px rgba(15,31,82,0.12);">
<tr><td style="background:linear-gradient(135deg,#2a4fb8,#0f1f52);padding:28px 32px;text-align:center;">
<div style="font-family:Poppins,'Segoe UI',Arial,sans-serif;font-weight:800;font-size:22px;letter-spacing:0.5px;">
<span style="color:#ffffff;">CODE </span><span style="color:#fb923c;">GURRU</span>
</div>
<div style="color:rgba(255,255,255,0.78);font-size:12px;font-weight:600;margin-top:4px;">${branch?.title || 'Code Guru'}</div>
</td></tr>
<tr><td style="padding:32px;">${bodyHtml}</td></tr>
<tr><td style="background:#f8fafc;padding:18px 32px;text-align:center;border-top:1px solid #e9edf3;">
<div style="font-size:11px;color:#64748b;font-weight:600;">${branch?.title || 'Code Guru'}${branch?.address ? ` · ${branch.address}` : ''}</div>
<div style="font-size:11px;color:#94a3b8;margin-top:4px;">${[branch?.phone ? `+91 ${String(branch.phone).replace(/^\+?91\s*/, '')}` : '', branch?.email].filter(Boolean).join(' · ')}</div>
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;

const button = (href, label) => `<a href="${href}" style="display:inline-block;background:#f97316;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:12px 24px;border-radius:12px;">${label}</a>`;

// ---------------------------------------------------------------------------
// ADMISSION WELCOME
// ---------------------------------------------------------------------------
function welcomeEmail({ student, admission, branch }) {
  const name = firstName(student?.name || admission.studentName);
  const studentId = admission.studentId || student?.studentId || '—';
  const body = `
    <h1 style="margin:0 0 4px;font-size:20px;color:#0f172a;">Welcome to Code Guru, ${name}! 🎉</h1>
    <p style="margin:0 0 20px;font-size:13px;color:#64748b;line-height:1.6;">
      Your admission into <b style="color:#0f172a;">${admission.courseName}</b> is confirmed. We're glad to have you with us —
      here's everything you need to get started.
    </p>
    <table role="presentation" width="100%" style="background:#f8fafc;border-radius:14px;margin-bottom:20px;">
      <tr><td style="padding:16px 18px;">
        <div style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.5px;">Your Student ID</div>
        <div style="font-size:18px;font-weight:800;color:#1d4ed8;font-family:'JetBrains Mono',Consolas,monospace;margin-top:2px;">${studentId}</div>
      </td></tr>
    </table>
    <p style="margin:0 0 8px;font-size:13px;color:#334155;font-weight:700;">How to log in to your student portal:</p>
    <p style="margin:0 0 20px;font-size:13px;color:#64748b;line-height:1.6;">
      Go to your My Batch page and sign in with your mobile number — we'll send a one-time code on WhatsApp, no password needed.
      From there you can check your batch timing, attendance, fees, ID card and certificate.
    </p>
    <div style="text-align:center;margin:24px 0 8px;">${button(`${siteUrl()}/my-batch`, 'Open My Batch')}</div>
    <p style="margin:24px 0 0;font-size:12px;color:#94a3b8;">Any questions? Just reply to this email or call your branch — we're happy to help.</p>
  `;
  return { subject: `Welcome to Code Guru, ${name} — your admission is confirmed`, html: shell(`Your Student ID is ${studentId}`, body, branch) };
}

/**
 * Admission-welcome email; auto=true only sends through SMTP and only once
 * per admission (mirrors sendWelcome's WhatsApp dedupe).
 */
export async function sendAdmissionWelcomeEmail({ admission, student, by = null, auto = false }) {
  const to = String(student?.email || '').trim();
  const base = {
    kind: 'welcome', channel: 'email', email: to, phone: student?.phone || admission.phone || '',
    name: student?.name || admission.studentName || '', branchCode: admission.branchCode || '',
    studentRef: admission.studentRef || student?._id || null, admissionId: admission._id || null,
    auto: Boolean(auto), byName: by?.name || '', byId: by?._id || null
  };
  if (!to) return { status: 'skipped', reason: 'no_email' };
  if (auto) {
    const done = await MessageLog.exists({ kind: 'welcome', channel: 'email', admissionId: admission._id, status: { $in: ['sent', 'dry_run'] } });
    if (done) return { status: 'skipped', reason: 'already_sent' };
  }
  const branch = await branchFor(admission.branchCode);
  const { subject, html } = welcomeEmail({ student, admission, branch });
  const r = await sendRawEmail({ to, subject, html });
  const status = r.success ? 'sent' : r.error === 'dry_run' ? 'dry_run' : r.error === 'not_configured' ? 'dry_run' : 'failed';
  await MessageLog.create({ ...base, text: subject, status, error: status === 'failed' ? r.error : '', messageId: r.messageId || '' });
  return { status, error: r.error };
}

// ---------------------------------------------------------------------------
// FEE RECEIPT
// ---------------------------------------------------------------------------
function receiptEmail({ student, payment, admission, branch }) {
  const name = firstName(student?.name || payment.studentName);
  const hasGst = Number(payment.gstRate) > 0;
  const row = (label, value, bold) => `
    <tr>
      <td style="padding:7px 0;font-size:12px;color:#64748b;">${label}</td>
      <td style="padding:7px 0;font-size:12px;color:#0f172a;text-align:right;font-weight:${bold ? 700 : 600};">${value}</td>
    </tr>`;
  const body = `
    <h1 style="margin:0 0 4px;font-size:20px;color:#0f172a;">Payment received — thank you, ${name}!</h1>
    <p style="margin:0 0 20px;font-size:13px;color:#64748b;line-height:1.6;">
      We've received your fee payment for <b style="color:#0f172a;">${payment.courseName}</b>. Here is your receipt for your records.
    </p>
    <table role="presentation" width="100%" style="background:#f8fafc;border-radius:14px;margin-bottom:20px;">
      <tr><td style="padding:18px 20px;">
        <table role="presentation" width="100%">
          ${row('Receipt no.', `<span style="font-family:'JetBrains Mono',Consolas,monospace;">${payment.receiptNo}</span>`)}
          ${row('Date', dateText(payment.paidOn))}
          ${row('Student', `${student?.name || payment.studentName} (${admission?.studentId || payment.studentId || '—'})`)}
          ${row('Course', payment.courseName)}
          ${row('Payment mode', String(payment.mode || '').toUpperCase())}
          ${payment.reference ? row('Reference', payment.reference) : ''}
          ${hasGst ? row(`Taxable amount`, rupee(payment.taxableAmount)) : ''}
          ${hasGst ? row(`CGST + SGST`, rupee((payment.cgst || 0) + (payment.sgst || 0))) : ''}
        </table>
        <div style="border-top:1px dashed #cbd5e1;margin:10px 0;"></div>
        <table role="presentation" width="100%">
          ${row('Amount paid', rupee(payment.amount), true)}
        </table>
      </td></tr>
    </table>
    <div style="text-align:center;margin:24px 0 8px;">${button(`${siteUrl()}/my-batch`, 'View My Fees')}</div>
    <p style="margin:24px 0 0;font-size:12px;color:#94a3b8;">This is a system-generated receipt. Keep it for your records.</p>
  `;
  return { subject: `Receipt ${payment.receiptNo} — ${rupee(payment.amount)} received`, html: shell(`Receipt ${payment.receiptNo}`, body, branch) };
}

/** Fee-receipt email; sent once per payment (never repeats for the same receipt). */
export async function sendFeeReceiptEmail({ payment, student, admission = null, by = null }) {
  const to = String(student?.email || '').trim();
  const base = {
    kind: 'fee_receipt', channel: 'email', email: to, phone: student?.phone || payment.studentId || '',
    name: student?.name || payment.studentName || '', branchCode: payment.branchCode || '',
    studentRef: payment.studentRef || student?._id || null, admissionId: payment.admissionId || null,
    paymentId: payment._id || null, auto: true, byName: by?.name || '', byId: by?._id || null
  };
  if (!to) return { status: 'skipped', reason: 'no_email' };
  const done = await MessageLog.exists({ kind: 'fee_receipt', channel: 'email', paymentId: payment._id, status: { $in: ['sent', 'dry_run'] } });
  if (done) return { status: 'skipped', reason: 'already_sent' };

  const branch = await branchFor(payment.branchCode);
  const { subject, html } = receiptEmail({ student, payment, admission, branch });
  const r = await sendRawEmail({ to, subject, html });
  const status = r.success ? 'sent' : r.error === 'dry_run' ? 'dry_run' : r.error === 'not_configured' ? 'dry_run' : 'failed';
  await MessageLog.create({ ...base, text: subject, status, error: status === 'failed' ? r.error : '', messageId: r.messageId || '' });
  return { status, error: r.error };
}
