/**
 * ============================================================================
 * CONTROLLER: STUDENT AUTH (studentAuthController.js)
 * ============================================================================
 * Mobile number + WhatsApp OTP registration / login for students.
 *
 *   POST /api/auth/student/send-otp     { phone }
 *   POST /api/auth/student/verify-otp   { phone, code, name?, email? }
 *   GET  /api/auth/student/me
 *   PUT  /api/auth/student/profile      { name?, email?, address?, city?, state? }
 *
 * First successful verification creates the Student and issues the permanent
 * Code Guru ID (CG-AYD-0001). The session is an httpOnly JWT cookie (cg_token).
 */

import crypto from 'crypto';
import mongoose from 'mongoose';
import { Student } from '../../models/Student.js';
import { OtpCode } from '../../models/OtpCode.js';
import { Lead } from '../../models/Lead.js';
import { sendOtpMessage, isOtpTemplateConfigured } from '../../services/whatsappService.js';
import { ensureStudentId } from '../../services/studentIdService.js';
import { broadcastRealtimeEvent } from '../../services/realtimeService.js';
import { cleanText } from '../../utils/sanitizeInput.js';
import { generateStudentToken, attachAuthCookie, clearAuthCookie, getJwtSecret, verifyToken, STUDENT_SESSION_MS } from '../../utils/jwtHelper.js';

const OTP_VALID_MS = 5 * 60 * 1000;      // code valid for 5 minutes
const RESEND_AFTER_MS = 60 * 1000;       // one send per minute per number
// OTPs per number per day. Local testing: no limit. Live site: OTP_MAX_PER_DAY in .env (default 10;
// 0 = no limit). Each WhatsApp OTP costs money, so keep a limit on the live site.
const maxSendsPerDay = () => {
  if (process.env.NODE_ENV !== 'production') return Infinity;
  const n = parseInt(process.env.OTP_MAX_PER_DAY ?? '10', 10);
  return Number.isFinite(n) && n > 0 ? n : Infinity;
};
// Where the OTP goes (OTP_MODE in .env):
//   screen   → no WhatsApp; the code is sent back and shown in the sign-up sheet (temporary, until WhatsApp is ready)
//   whatsapp → sent on WhatsApp only (never shown on screen)
//   not set  → screen when running locally without a WhatsApp OTP template, otherwise whatsapp
// Production never shows the code on screen, whatever OTP_MODE says: anyone who knows a
// phone number could otherwise log in as that student.
const otpOnScreen = () => {
  if (process.env.NODE_ENV === 'production') return false;
  const mode = String(process.env.OTP_MODE || '').toLowerCase().trim();
  if (mode === 'screen') return true;
  if (mode === 'whatsapp') return false;
  return process.env.NODE_ENV !== 'production' && !isOtpTemplateConfigured();
};
const MAX_VERIFY_ATTEMPTS = 5;          // wrong codes before the code is burnt
const SESSION_MS = STUDENT_SESSION_MS; // stays logged in until Logout (renewed daily)
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const cleanPhone = (value) => String(value || '').replace(/[^0-9]/g, '').slice(-10);
const isValidIndianMobile = (p) => /^[6-9]\d{9}$/.test(p) && !/^(\d)\1{9}$/.test(p);
const istDay = () => new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
const hashCode = (phone, code) =>
  crypto.createHash('sha256').update(`${phone}:${code}:${getJwtSecret()}`).digest('hex');
const safeEqual = (a, b) => {
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};

const startSession = (res, student) => {
  const token = generateStudentToken({
    sub: student._id,
    phone: student.phone,
    email: student.email,
    tokenVersion: student.tokenVersion || 0
  });
  attachAuthCookie(res, 'cg_token', token, SESSION_MS);
};

/**
 * @route POST /api/auth/student/send-otp
 */
export const sendStudentOtp = async (req, res) => {
  try {
    const phone = cleanPhone(req.body?.phone);
    if (!isValidIndianMobile(phone)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid 10-digit mobile number.' });
    }

    const now = Date.now();
    const today = istDay();
    const existing = await OtpCode.findOne({ phone });

    if (existing?.lastSentAt && now - existing.lastSentAt.getTime() < RESEND_AFTER_MS) {
      const wait = Math.ceil((RESEND_AFTER_MS - (now - existing.lastSentAt.getTime())) / 1000);
      return res.status(429).json({ success: false, message: `Please wait ${wait} seconds before requesting a new OTP.`, retryAfterSec: wait });
    }
    const sentToday = existing && existing.sendDay === today ? existing.sendCount : 0;
    if (sentToday >= maxSendsPerDay()) {
      return res.status(429).json({ success: false, message: 'OTP limit reached for today. Please try again tomorrow or call us.' });
    }

    const code = crypto.randomInt(100000, 1000000).toString();
    await OtpCode.findOneAndUpdate(
      { phone },
      {
        phone,
        codeHash: hashCode(phone, code),
        attempts: 0,
        lastSentAt: new Date(now),
        sendDay: today,
        sendCount: sentToday + 1,
        codeExpiresAt: new Date(now + OTP_VALID_MS),
        expiresAt: new Date(now + 24 * 60 * 60 * 1000)
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    const onScreen = otpOnScreen();
    const sent = onScreen ? { success: true } : await sendOtpMessage(phone, code);
    if (!sent.success) {
      return res.status(502).json({
        success: false,
        message: 'We could not send the OTP on WhatsApp right now. Please try again in a minute, or call us.'
      });
    }

    const isRegistered = Boolean(await Student.exists({ phone }));
    return res.json({
      success: true,
      message: onScreen ? 'OTP generated.' : 'OTP sent on WhatsApp.',
      isRegistered,
      expiresInSec: OTP_VALID_MS / 1000,
      resendAfterSec: RESEND_AFTER_MS / 1000,
      // Temporary screen mode: the sheet shows this code (no WhatsApp message is sent)
      ...(onScreen ? { screenOtp: code } : {})
    });
  } catch (error) {
    console.error('[sendStudentOtp Error]:', error.message);
    return res.status(500).json({ success: false, message: 'Could not send OTP. Please try again.' });
  }
};

/**
 * @route POST /api/auth/student/verify-otp
 */
export const verifyStudentOtp = async (req, res) => {
  try {
    const phone = cleanPhone(req.body?.phone);
    const code = String(req.body?.code || '').replace(/[^0-9]/g, '');
    const name = cleanText(String(req.body?.name || '')).slice(0, 80);
    const email = String(req.body?.email || '').toLowerCase().trim().slice(0, 120);

    if (!isValidIndianMobile(phone) || code.length !== 6) {
      return res.status(400).json({ success: false, message: 'Please enter the 6-digit OTP.' });
    }

    const otp = await OtpCode.findOne({ phone });
    if (!otp || !otp.codeExpiresAt || otp.codeExpiresAt.getTime() < Date.now()) {
      return res.status(400).json({ success: false, message: 'OTP has expired. Please request a new one.', expired: true });
    }
    if (otp.attempts >= MAX_VERIFY_ATTEMPTS) {
      return res.status(429).json({ success: false, message: 'Too many wrong attempts. Please request a new OTP.', expired: true });
    }

    if (!safeEqual(otp.codeHash, hashCode(phone, code))) {
      otp.attempts += 1;
      if (otp.attempts >= MAX_VERIFY_ATTEMPTS) otp.codeExpiresAt = new Date(0);
      await otp.save();
      const left = Math.max(0, MAX_VERIFY_ATTEMPTS - otp.attempts);
      return res.status(400).json({
        success: false,
        message: left ? `Wrong OTP. ${left} attempt${left === 1 ? '' : 's'} left.` : 'Too many wrong attempts. Please request a new OTP.',
        expired: left === 0
      });
    }

    let student = await Student.findOne({ phone });
    const isNew = !student;

    // New students must give a name; keep the OTP valid so they can retry with it
    if (isNew && name.length < 2) {
      return res.status(400).json({ success: false, message: 'Please enter your full name.', needsName: true });
    }
    if (email && !EMAIL_RE.test(email)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
    }

    // Code is correct: burn it
    await OtpCode.deleteOne({ _id: otp._id });

    const latestLead = await Lead.findOne({ phone }).sort({ createdAt: -1 }).select('leadId city state').lean();

    if (isNew) {
      student = new Student({
        phone,
        name,
        email,
        city: latestLead?.city || '',
        state: latestLead?.state || '',
        leadId: latestLead?.leadId || ''
      });
    } else {
      if (student.isActive === false) {
        return res.status(403).json({ success: false, message: 'Your account is deactivated. Please contact Code Guru.' });
      }
      if (student.accessValidTill && student.accessValidTill.getTime() < Date.now()) {
        return res.status(403).json({ success: false, message: 'Your portal access has expired. Please contact Code Guru to extend it.' });
      }
      // Fill gaps for accounts made before OTP login existed
      if (name.length >= 2 && (!student.name || /^Student \d{4}$/.test(student.name))) student.name = name;
      if (email && !student.email) student.email = email;
      if (!student.leadId && latestLead?.leadId) student.leadId = latestLead.leadId;
    }

    await ensureStudentId(student);
    student.phoneVerifiedAt = student.phoneVerifiedAt || new Date();
    student.lastLoginAt = new Date();

    try {
      await student.save();
    } catch (saveErr) {
      // Two verifications racing for the same new number: use the account that won
      if (saveErr.code === 11000 && isNew) {
        student = await Student.findOne({ phone });
        if (!student) throw saveErr;
      } else {
        throw saveErr;
      }
    }

    // Link this number's CRM leads to the student
    await Lead.updateMany({ phone, studentId: { $in: [null, ''] } }, { $set: { studentId: student.studentId } }).catch(() => {});
    if (isNew) broadcastRealtimeEvent('students_updated', { type: 'students_updated' });

    startSession(res, student);
    return res.status(isNew ? 201 : 200).json({
      success: true,
      isNew,
      message: isNew ? `Welcome to Code Guru! Your Student ID is ${student.studentId}.` : 'Logged in successfully.',
      student: student.toPublicJSON()
    });
  } catch (error) {
    console.error('[verifyStudentOtp Error]:', error.message);
    return res.status(500).json({ success: false, message: 'Could not verify OTP. Please try again.' });
  }
};

/**
 * @route GET /api/auth/student/me   (requireStudent)
 */
export const getStudentMe = async (req, res) => {
  return res.json({ success: true, student: req.student.toPublicJSON() });
};

/**
 * @route PUT /api/auth/student/profile   (requireStudent)
 * Students may edit contact details only. Phone, legal name, Aadhaar, branch
 * and status are set by staff.
 */
export const updateStudentProfile = async (req, res) => {
  try {
    const student = req.student;
    const body = req.body || {};

    if (body.name !== undefined) {
      const name = cleanText(String(body.name)).slice(0, 80);
      if (name.length < 2) return res.status(400).json({ success: false, message: 'Please enter your full name.' });
      student.name = name;
    }
    if (body.email !== undefined) {
      const email = String(body.email).toLowerCase().trim().slice(0, 120);
      if (email && !EMAIL_RE.test(email)) return res.status(400).json({ success: false, message: 'Please enter a valid email address.' });
      student.email = email;
    }
    for (const field of ['address', 'city', 'state']) {
      if (body[field] !== undefined) student[field] = cleanText(String(body[field])).slice(0, 200);
    }

    await student.save();
    return res.json({ success: true, message: 'Profile updated.', student: student.toPublicJSON() });
  } catch (error) {
    console.error('[updateStudentProfile Error]:', error.message);
    return res.status(500).json({ success: false, message: 'Could not update profile.' });
  }
};

/**
 * @route POST /api/auth/student/logout
 * Clears only the student cookie (an admin session on the same API domain is untouched).
 */
export const logoutStudent = async (req, res) => {
  // Revoke the session on the server too: bumping tokenVersion makes any copy of the
  // old cookie stop working (the JWT alone is otherwise valid until it expires).
  try {
    const token = req.cookies?.cg_token;
    const decoded = token ? verifyToken(token) : null;
    if (decoded?.type === 'student' && mongoose.Types.ObjectId.isValid(decoded.sub)) {
      await Student.updateOne({ _id: decoded.sub }, { $inc: { tokenVersion: 1 } });
    }
  } catch (err) {
    console.warn('[logoutStudent] session revoke skipped:', err.message);
  }
  clearAuthCookie(res, 'cg_token');
  return res.json({ success: true, message: 'Logged out' });
};
