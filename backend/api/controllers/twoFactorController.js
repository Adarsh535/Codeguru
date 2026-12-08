/**
 * ============================================================================
 * CONTROLLER: TWO-FACTOR LOGIN (twoFactorController.js)
 * ============================================================================
 * Every staff member can turn on a second step for their own login: a 6-digit
 * code from an authenticator app (Google / Microsoft Authenticator, Authy).
 *
 * GET  /api/admin/security/2fa                 my status
 * POST /api/admin/security/2fa/setup           { password } → QR + key (not on yet)
 * POST /api/admin/security/2fa/enable          { code } → on, returns backup codes once
 * POST /api/admin/security/2fa/disable         { password, code }
 * POST /api/admin/security/2fa/backup-codes    { code } → new backup codes
 * GET  /api/admin/security/2fa/staff           owner: who has it on
 * POST /api/admin/security/2fa/staff/:id/reset owner: turn it off for a staff member (lost phone)
 */
import bcrypt from 'bcryptjs';
import QRCode from 'qrcode';
import { Admin } from '../../models/Admin.js';
import { recordAuditLog } from '../../services/auditService.js';
import { sealSecret, openSecret } from '../../utils/secretBox.js';
import { newSecret, verifyCode, otpauthUrl, newBackupCodes, useBackupCode } from '../../services/totpService.js';
import { fail, isId } from '../../services/opsHelpers.js';

const SECRET_FIELDS = '+twoFactorSecret +twoFactorPending +twoFactorBackupCodes +twoFactorLastStep';

/**
 * Check the second step for an admin document loaded with SECRET_FIELDS.
 * Accepts an authenticator code or a backup code. Saves nothing: the caller
 * saves the admin when the result is ok (lastStep / backup codes change).
 */
export const checkSecondFactor = (admin, code) => {
  const secret = openSecret(admin.twoFactorSecret);
  const raw = String(code || '').trim();
  if (!secret || !raw) return { ok: false };
  if (/^\d{3}\s?\d{3}$/.test(raw)) {
    const step = verifyCode(secret, raw, { lastStep: admin.twoFactorLastStep ?? -1 });
    if (step < 0) return { ok: false };
    admin.twoFactorLastStep = step;
    return { ok: true, via: 'app' };
  }
  const left = useBackupCode(admin.twoFactorBackupCodes, raw);
  if (!left) return { ok: false };
  admin.twoFactorBackupCodes = left;
  return { ok: true, via: 'backup', backupCodesLeft: left.length };
};

const me = (req) => Admin.findById(req.admin._id).select(`${SECRET_FIELDS} +password`);
const statusOf = (a) => ({ enabled: Boolean(a.twoFactorEnabled), enabledAt: a.twoFactorEnabledAt || null, backupCodesLeft: (a.twoFactorBackupCodes || []).length });
const passwordOk = async (a, password) => typeof password === 'string' && password.length > 0 && a.password && bcrypt.compare(password, a.password);

export const getMyTwoFactor = async (req, res) => {
  try {
    const a = await me(req);
    if (!a) return fail(res, 404, 'Account not found');
    return res.json({ success: true, data: statusOf(a) });
  } catch (error) {
    console.error('[getMyTwoFactor Error]:', error.message);
    return fail(res, 500, 'Could not load 2-step login');
  }
};

export const startTwoFactorSetup = async (req, res) => {
  try {
    const a = await me(req);
    if (!a) return fail(res, 404, 'Account not found');
    if (a.twoFactorEnabled) return fail(res, 409, '2-step login is already on');
    if (!(await passwordOk(a, req.body?.password))) return fail(res, 401, 'Password is not correct');
    const secret = newSecret();
    a.twoFactorPending = sealSecret(secret);
    await a.save();
    const url = otpauthUrl({ secret, account: a.email });
    const qr = await QRCode.toDataURL(url, { margin: 1, width: 220, errorCorrectionLevel: 'M' });
    return res.json({ success: true, data: { qr, key: secret.replace(/(.{4})/g, '$1 ').trim(), otpauthUrl: url } });
  } catch (error) {
    console.error('[startTwoFactorSetup Error]:', error.message);
    return fail(res, 500, 'Could not start 2-step login setup');
  }
};

export const enableTwoFactor = async (req, res) => {
  try {
    const a = await me(req);
    if (!a) return fail(res, 404, 'Account not found');
    if (a.twoFactorEnabled) return fail(res, 409, '2-step login is already on');
    const pending = openSecret(a.twoFactorPending);
    if (!pending) return fail(res, 400, 'Start the setup again (scan the QR code first)');
    const step = verifyCode(pending, req.body?.code);
    if (step < 0) return fail(res, 400, 'Code is not correct. Check the phone time is automatic and try the newest code.');
    const backup = newBackupCodes();
    a.twoFactorSecret = a.twoFactorPending;
    a.twoFactorPending = '';
    a.twoFactorEnabled = true;
    a.twoFactorEnabledAt = new Date();
    a.twoFactorLastStep = step;
    a.twoFactorBackupCodes = backup.hashes;
    await a.save();
    await recordAuditLog({ action: 'TWO_FACTOR_ENABLE', admin: req.admin, targetType: 'Admin', targetId: a._id, details: {}, req }).catch(() => {});
    return res.json({ success: true, message: '2-step login is on', data: { ...statusOf(a), backupCodes: backup.plain } });
  } catch (error) {
    console.error('[enableTwoFactor Error]:', error.message);
    return fail(res, 500, 'Could not turn on 2-step login');
  }
};

export const disableTwoFactor = async (req, res) => {
  try {
    const a = await me(req);
    if (!a) return fail(res, 404, 'Account not found');
    if (!a.twoFactorEnabled) return fail(res, 409, '2-step login is already off');
    if (!(await passwordOk(a, req.body?.password))) return fail(res, 401, 'Password is not correct');
    if (!checkSecondFactor(a, req.body?.code).ok) return fail(res, 400, 'Code is not correct');
    clear(a);
    await a.save();
    await recordAuditLog({ action: 'TWO_FACTOR_DISABLE', admin: req.admin, targetType: 'Admin', targetId: a._id, details: { by: 'self' }, req }).catch(() => {});
    return res.json({ success: true, message: '2-step login is off', data: statusOf(a) });
  } catch (error) {
    console.error('[disableTwoFactor Error]:', error.message);
    return fail(res, 500, 'Could not turn off 2-step login');
  }
};

export const regenerateBackupCodes = async (req, res) => {
  try {
    const a = await me(req);
    if (!a) return fail(res, 404, 'Account not found');
    if (!a.twoFactorEnabled) return fail(res, 409, 'Turn on 2-step login first');
    const check = checkSecondFactor(a, req.body?.code);
    if (!check.ok || check.via !== 'app') return fail(res, 400, 'Enter the current code from the authenticator app');
    const backup = newBackupCodes();
    a.twoFactorBackupCodes = backup.hashes;
    await a.save();
    return res.json({ success: true, message: 'New backup codes made. The old ones no longer work.', data: { ...statusOf(a), backupCodes: backup.plain } });
  } catch (error) {
    console.error('[regenerateBackupCodes Error]:', error.message);
    return fail(res, 500, 'Could not make new backup codes');
  }
};

function clear(a) {
  a.twoFactorEnabled = false;
  a.twoFactorEnabledAt = null;
  a.twoFactorSecret = '';
  a.twoFactorPending = '';
  a.twoFactorBackupCodes = [];
  a.twoFactorLastStep = -1;
}

// ---- owner
export const listStaffTwoFactor = async (req, res) => {
  if (!req.access?.isOwner) return fail(res, 403, 'Only the Master Admin can see this');
  try {
    const rows = await Admin.find({}).select('name email role branchCode isActive twoFactorEnabled twoFactorEnabledAt lastLoginAt').sort({ name: 1 }).lean();
    return res.json({
      success: true,
      data: rows.map((a) => ({ id: a._id, name: a.name, email: a.email, role: a.role, branchCode: a.branchCode || '', isActive: a.isActive !== false, enabled: Boolean(a.twoFactorEnabled), enabledAt: a.twoFactorEnabledAt, lastLoginAt: a.lastLoginAt }))
    });
  } catch (error) {
    console.error('[listStaffTwoFactor Error]:', error.message);
    return fail(res, 500, 'Could not load staff');
  }
};

export const resetStaffTwoFactor = async (req, res) => {
  if (!req.access?.isOwner) return fail(res, 403, 'Only the Master Admin can do this');
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Staff not found');
    if (String(req.params.id) === String(req.admin._id)) return fail(res, 400, 'Turn off your own 2-step login from "My account" (needs your code)');
    const a = await Admin.findById(req.params.id).select(SECRET_FIELDS);
    if (!a) return fail(res, 404, 'Staff not found');
    if (!a.twoFactorEnabled) return fail(res, 409, '2-step login is already off for this person');
    clear(a);
    a.tokenVersion = (a.tokenVersion || 0) + 1; // sign them out everywhere
    await a.save();
    await recordAuditLog({ action: 'TWO_FACTOR_DISABLE', admin: req.admin, targetType: 'Admin', targetId: a._id, details: { by: 'owner', staff: a.email }, req }).catch(() => {});
    return res.json({ success: true, message: `2-step login turned off for ${a.name}. They can turn it on again after logging in.` });
  } catch (error) {
    console.error('[resetStaffTwoFactor Error]:', error.message);
    return fail(res, 500, 'Could not reset 2-step login');
  }
};
