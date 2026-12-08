/**
 * ============================================================================
 * CONTROLLER: BRANCHES, STAFF, ROLES & AUDIT (accessController.js)
 * ============================================================================
 * Rules (from the portal plan):
 *  - Owner sees and manages everything.
 *  - A staff member can add staff only with "staff:add" AND the grant power,
 *    only into their own branch (unless their role covers all branches),
 *    and only with a role whose permissions are within their own access.
 *  - A staff member can manage only the staff created by them or below them.
 *  - Effective access is re-checked on every request, so taking access away
 *    from someone also takes it away from everyone they gave access to.
 *  - Every change is written to the audit log.
 */

import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { Admin } from '../../models/Admin.js';
import { Role } from '../../models/Role.js';
import { Branch } from '../../models/Branch.js';
import { Student } from '../../models/Student.js';
import { AuditLog } from '../../models/AuditLog.js';
import { recordAuditLog } from '../../services/auditService.js';
import {
  resolveAccess,
  can,
  getDescendantIds,
  branchExists
} from '../../services/accessService.js';
import {
  MODULES,
  ACTIONS,
  normalizePermissions,
  isSubsetPermissions
} from '../../config/permissions.js';
import { cleanText } from '../../utils/sanitizeInput.js';
import { sealSecret, openSecret } from '../../utils/secretBox.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BRANCH_CODE_RE = /^[A-Z]{2,6}$/;
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ''));
const fail = (res, status, message, extra = {}) => res.status(status).json({ success: false, message, ...extra });
const cleanPhone = (v) => String(v || '').replace(/[^0-9]/g, '').slice(-10);

const publicStaff = (a, extra = {}) => ({
  id: a._id,
  name: a.name,
  email: a.email,
  phone: a.phone || '',
  role: a.role,
  roleId: a.roleId || null,
  branchCode: a.branchCode || '',
  canGrant: Boolean(a.canGrant),
  isActive: a.isActive !== false,
  createdBy: a.createdBy || null,
  lastLoginAt: a.lastLoginAt || null,
  createdAt: a.createdAt,
  ...extra
});

/** Staff the caller may edit: owner → everyone but themselves; others → their downline only. */
const manageableIds = async (req) => {
  if (req.access.isOwner) return null; // null = everyone
  return getDescendantIds(req.admin._id);
};

// ---------------------------------------------------------------------------
// ME
// ---------------------------------------------------------------------------

/** GET /api/admin/me → profile + effective access (drives the sidebar) */
export const getMyAccess = async (req, res) => {
  const a = req.admin;
  return res.json({
    success: true,
    user: publicStaff(a),
    access: req.access,
    modules: MODULES,
    actions: ACTIONS
  });
};

// ---------------------------------------------------------------------------
// BRANCHES
// ---------------------------------------------------------------------------

/** GET /api/admin/branches → branches with staff + student counts */
export const listBranchesAdmin = async (req, res) => {
  try {
    const filter = (req.access.isOwner || req.access.branchScope === 'all')
      ? {}
      : { code: req.access.branchCode || '__none__' };
    const branches = await Branch.find(filter).sort({ createdAt: 1 }).lean();
    const [staffCounts, studentCounts] = await Promise.all([
      Admin.aggregate([{ $group: { _id: '$branchCode', n: { $sum: 1 } } }]),
      Student.aggregate([{ $group: { _id: '$branchCode', n: { $sum: 1 } } }])
    ]);
    const countOf = (rows, code) => rows.find((r) => (r._id || '') === code)?.n || 0;
    const managers = await Admin.find({ _id: { $in: branches.map((b) => b.managerId).filter(Boolean) } })
      .select('name').lean();
    return res.json({
      success: true,
      data: branches.map((b) => ({
        ...b,
        managerName: managers.find((m) => m._id.equals(b.managerId))?.name || '',
        staffCount: b.code ? countOf(staffCounts, b.code) : 0,
        studentCount: b.code ? countOf(studentCounts, b.code) : 0
      }))
    });
  } catch (error) {
    console.error('[listBranchesAdmin Error]:', error.message);
    return fail(res, 500, 'Could not load branches.');
  }
};

const readBranchBody = (body, { requireTitle }) => {
  const out = {};
  if (body.title !== undefined || requireTitle) {
    out.title = cleanText(String(body.title || '')).slice(0, 80);
    if (out.title.length < 2) return { error: 'Branch name is required.' };
  }
  if (body.code !== undefined) {
    const code = String(body.code || '').toUpperCase().trim();
    if (!BRANCH_CODE_RE.test(code)) return { error: 'Branch code must be 2-6 capital letters (e.g. AYD, LKO).' };
    out.code = code;
  }
  for (const f of ['address', 'city', 'phone', 'email', 'gstNo', 'billSeries']) {
    if (body[f] !== undefined) out[f] = cleanText(String(body[f] || '')).slice(0, 200);
  }
  if (out.gstNo) out.gstNo = out.gstNo.toUpperCase();
  if (body.isActive !== undefined) out.isActive = Boolean(body.isActive);
  // Branch location for student punch-in (both or neither)
  if (body.lat !== undefined || body.lng !== undefined) {
    const empty = (v) => v === null || v === undefined || String(v).trim() === '';
    if (empty(body.lat) && empty(body.lng)) {
      out.lat = null;
      out.lng = null;
    } else {
      const lat = Number(body.lat);
      const lng = Number(body.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        return { error: 'Branch location must be a valid latitude and longitude.' };
      }
      out.lat = Math.round(lat * 1e6) / 1e6;
      out.lng = Math.round(lng * 1e6) / 1e6;
    }
  }
  if (body.punchRadiusM !== undefined) {
    const r = Math.round(Number(body.punchRadiusM));
    if (!Number.isFinite(r) || r < 30 || r > 1000) return { error: 'Punch-in radius must be 30 to 1000 metres.' };
    out.punchRadiusM = r;
  }
  if (body.studentPunch !== undefined) out.studentPunch = Boolean(body.studentPunch);
  if (body.managerId !== undefined) {
    if (body.managerId && !isId(body.managerId)) return { error: 'Invalid manager.' };
    out.managerId = body.managerId || null;
  }
  return { data: out };
};

/** POST /api/admin/branches */
export const createBranch = async (req, res) => {
  try {
    const { data, error } = readBranchBody(req.body || {}, { requireTitle: true });
    if (error) return fail(res, 400, error);
    if (!data.code) return fail(res, 400, 'Branch code is required (e.g. LKO).');
    if (await branchExists(data.code)) return fail(res, 409, `Branch code ${data.code} is already used.`);
    const branch = await Branch.create(data);
    await recordAuditLog({ action: 'BRANCH_CREATE', admin: req.admin, targetType: 'Branch', targetId: branch._id, details: data, req });
    return res.status(201).json({ success: true, message: 'Branch created.', data: branch });
  } catch (error) {
    console.error('[createBranch Error]:', error.message);
    return fail(res, 500, 'Could not create branch.');
  }
};

/** PUT /api/admin/branches/:id */
export const updateBranch = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 400, 'Invalid branch.');
    const branch = await Branch.findById(req.params.id);
    if (!branch) return fail(res, 404, 'Branch not found.');
    if (!req.access.isOwner && req.access.branchScope !== 'all' && branch.code !== req.access.branchCode) {
      return fail(res, 403, 'You can only edit your own branch.');
    }
    const { data, error } = readBranchBody(req.body || {}, { requireTitle: false });
    if (error) return fail(res, 400, error);
    if (data.code && data.code !== branch.code) {
      if (branch.code) return fail(res, 400, 'Branch code cannot be changed once set (it is part of student IDs).');
      if (await branchExists(data.code)) return fail(res, 409, `Branch code ${data.code} is already used.`);
    }
    const before = {};
    for (const k of Object.keys(data)) before[k] = branch[k];
    Object.assign(branch, data);
    if (branch.studentPunch && (branch.lat === null || branch.lng === null || branch.lat === undefined)) {
      return fail(res, 400, 'Set the branch location first, then turn on student punch-in.');
    }
    await branch.save();
    await recordAuditLog({ action: 'BRANCH_UPDATE', admin: req.admin, targetType: 'Branch', targetId: branch._id, details: { before, after: data }, req });
    return res.json({ success: true, message: 'Branch saved.', data: branch });
  } catch (error) {
    console.error('[updateBranch Error]:', error.message);
    return fail(res, 500, 'Could not save branch.');
  }
};

// ---------------------------------------------------------------------------
// ROLES
// ---------------------------------------------------------------------------

/** GET /api/admin/roles */
export const listRoles = async (req, res) => {
  try {
    const roles = await Role.find({}).sort({ isSystem: -1, name: 1 }).lean();
    const usage = await Admin.aggregate([{ $match: { roleId: { $ne: null } } }, { $group: { _id: '$roleId', n: { $sum: 1 } } }]);
    return res.json({
      success: true,
      data: roles.map((r) => {
        const permissions = normalizePermissions(r.permissions);
        return {
          ...r,
          permissions,
          staffCount: usage.find((u) => u._id.equals(r._id))?.n || 0,
          editable: req.access.isOwner || (!r.isSystem && canManageRoles(req) && Boolean(r.createdBy?.equals?.(req.admin._id))),
          // Can the caller hand this role to someone?
          assignable: req.access.isOwner || (
            req.access.canGrant &&
            isSubsetPermissions(permissions, req.access.permissions) &&
            (r.branchScope !== 'all' || req.access.branchScope === 'all')
          )
        };
      }),
      modules: MODULES,
      actions: ACTIONS
    });
  } catch (error) {
    console.error('[listRoles Error]:', error.message);
    return fail(res, 500, 'Could not load roles.');
  }
};

const readRoleBody = (req, body, { creating }) => {
  const out = {};
  if (body.name !== undefined || creating) {
    out.name = cleanText(String(body.name || '')).slice(0, 60);
    if (out.name.length < 2) return { error: 'Role name is required.' };
  }
  if (body.description !== undefined) out.description = cleanText(String(body.description || '')).slice(0, 200);
  if (body.branchScope !== undefined) {
    out.branchScope = body.branchScope === 'all' ? 'all' : 'own';
    if (out.branchScope === 'all' && !req.access.isOwner && req.access.branchScope !== 'all') {
      return { error: 'You cannot create an all-branch role.' };
    }
  }
  if (body.ownBatchesOnly !== undefined) out.ownBatchesOnly = Boolean(body.ownBatchesOnly);
  if (body.permissions !== undefined || creating) {
    out.permissions = normalizePermissions(body.permissions);
    if (!req.access.isOwner && !isSubsetPermissions(out.permissions, req.access.permissions)) {
      return { error: 'A role cannot have more access than you have.' };
    }
  }
  return { data: out };
};

const canManageRoles = (req) => req.access.isOwner || (req.access.canGrant && can(req.access, 'staff', 'add'));

/** POST /api/admin/roles */
export const createRole = async (req, res) => {
  try {
    if (!canManageRoles(req)) return fail(res, 403, 'You need the power to give access to create roles.');
    const { data, error } = readRoleBody(req, req.body || {}, { creating: true });
    if (error) return fail(res, 400, error);
    const base = data.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'role';
    let key = base;
    for (let i = 2; await Role.exists({ key }); i += 1) key = `${base}_${i}`;
    const role = await Role.create({ ...data, key, isSystem: false, createdBy: req.admin._id });
    await recordAuditLog({ action: 'ROLE_CREATE', admin: req.admin, targetType: 'Role', targetId: role._id, details: { name: role.name, permissions: data.permissions, branchScope: role.branchScope }, req });
    return res.status(201).json({ success: true, message: 'Role created.', data: role });
  } catch (error) {
    console.error('[createRole Error]:', error.message);
    return fail(res, 500, 'Could not create role.');
  }
};

/** PUT /api/admin/roles/:id */
export const updateRole = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 400, 'Invalid role.');
    const role = await Role.findById(req.params.id);
    if (!role) return fail(res, 404, 'Role not found.');
    if (!req.access.isOwner) {
      if (role.isSystem) return fail(res, 403, 'Only the owner can change built-in roles.');
      if (!canManageRoles(req) || !role.createdBy?.equals(req.admin._id)) {
        return fail(res, 403, 'You can only change roles you created.');
      }
    }
    const { data, error } = readRoleBody(req, req.body || {}, { creating: false });
    if (error) return fail(res, 400, error);
    const before = { name: role.name, permissions: normalizePermissions(role.permissions), branchScope: role.branchScope };
    Object.assign(role, data);
    role.markModified('permissions');
    await role.save();
    await recordAuditLog({ action: 'ROLE_UPDATE', admin: req.admin, targetType: 'Role', targetId: role._id, details: { before, after: data }, req });
    return res.json({ success: true, message: 'Role saved. Staff with this role get the new access right away.', data: role });
  } catch (error) {
    console.error('[updateRole Error]:', error.message);
    return fail(res, 500, 'Could not save role.');
  }
};

/** DELETE /api/admin/roles/:id */
export const deleteRole = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 400, 'Invalid role.');
    const role = await Role.findById(req.params.id);
    if (!role) return fail(res, 404, 'Role not found.');
    if (role.isSystem) return fail(res, 400, 'Built-in roles cannot be deleted.');
    if (!req.access.isOwner && !(canManageRoles(req) && role.createdBy?.equals(req.admin._id))) {
      return fail(res, 403, 'You can only delete roles you created.');
    }
    const inUse = await Admin.countDocuments({ roleId: role._id });
    if (inUse) return fail(res, 400, `${inUse} staff member(s) still have this role. Change their role first.`);
    await role.deleteOne();
    await recordAuditLog({ action: 'ROLE_DELETE', admin: req.admin, targetType: 'Role', targetId: role._id, details: { name: role.name }, req });
    return res.json({ success: true, message: 'Role deleted.' });
  } catch (error) {
    console.error('[deleteRole Error]:', error.message);
    return fail(res, 500, 'Could not delete role.');
  }
};

// ---------------------------------------------------------------------------
// STAFF
// ---------------------------------------------------------------------------

/** GET /api/admin/staff */
export const listStaff = async (req, res) => {
  try {
    const filter = {};
    if (!req.access.isOwner) {
      const down = await getDescendantIds(req.admin._id);
      const or = [{ _id: { $in: [req.admin._id, ...down] } }];
      // Same-branch colleagues are visible (read-only) to people allowed to view staff
      if (req.access.branchScope === 'all') or.push({});
      else if (req.access.branchCode) or.push({ branchCode: req.access.branchCode });
      filter.$or = or;
    }
    if (req.query.branch) filter.branchCode = String(req.query.branch).toUpperCase();

    const [staff, roles, manageable] = await Promise.all([
      Admin.find(filter).select('-password +loginPasswordEnc').sort({ createdAt: 1 }).lean(),
      Role.find({}).select('name').lean(),
      manageableIds(req)
    ]);
    const creators = await Admin.find({ _id: { $in: staff.map((s) => s.createdBy).filter(Boolean) } }).select('name').lean();

    const rows = await Promise.all(staff.map(async (s) => {
      const access = await resolveAccess(s);
      const isSelf = s._id.equals(req.admin._id);
      return publicStaff(s, {
        roleName: access.roleName || roles.find((r) => r._id.equals(s.roleId))?.name || s.role,
        createdByName: s.createdBy ? (creators.find((c) => c._id.equals(s.createdBy))?.name || '—') : 'Owner',
        isOwner: s.role === 'Master Admin',
        isSelf,
        // Owner only: whether a login password copy is saved (the value itself comes from /staff/:id/password)
        ...(req.access.isOwner ? { hasSavedPassword: Boolean(s.loginPasswordEnc), passwordSetBy: s.passwordSetBy || '' } : {}),
        blocked: access.blocked,
        blockedReason: access.blockedReason,
        permissions: access.permissions,
        branchScope: access.branchScope,
        canManage: !isSelf && s.role !== 'Master Admin' && (manageable === null || manageable.some((id) => id.equals(s._id)))
      });
    }));

    return res.json({ success: true, data: rows });
  } catch (error) {
    console.error('[listStaff Error]:', error.message);
    return fail(res, 500, 'Could not load staff.');
  }
};

/**
 * GET /api/admin/staff/:id/password   (owner / Master Admin only)
 * Shows the login email + password the staff member was given. Every view is audit-logged.
 */
export const getStaffLogin = async (req, res) => {
  try {
    if (!req.access?.isOwner) return fail(res, 403, 'Only the Master Admin can see staff passwords.');
    if (!isId(req.params.id)) return fail(res, 404, 'Staff not found.');
    const staff = await Admin.findById(req.params.id).select('name email role loginPasswordEnc passwordSetBy').lean();
    if (!staff || staff.role === 'Master Admin') return fail(res, 404, 'Staff not found.');
    const password = openSecret(staff.loginPasswordEnc);
    await recordAuditLog({ action: 'STAFF_PASSWORD_VIEW', admin: req.admin, targetType: 'Admin', targetId: staff._id, details: { email: staff.email }, req });
    return res.json({
      success: true,
      data: {
        email: staff.email,
        password,
        changedBySelf: !password && staff.passwordSetBy === 'self'
      }
    });
  } catch (error) {
    console.error('[getStaffLogin Error]:', error.message);
    return fail(res, 500, 'Could not load the login details.');
  }
};

/** Checks shared by create/update: role + branch the caller is allowed to hand out. */
const validateGrant = async (req, { roleId, branchCode, canGrant }) => {
  const role = roleId && isId(roleId) ? await Role.findById(roleId).lean() : null;
  if (!role) return { error: 'Please choose a role.' };
  const rolePerms = normalizePermissions(role.permissions);

  if (!req.access.isOwner) {
    if (!req.access.canGrant) return { error: 'You do not have the power to give access.' };
    if (!isSubsetPermissions(rolePerms, req.access.permissions)) {
      return { error: `The role "${role.name}" has more access than you. You cannot give it.` };
    }
    if (role.branchScope === 'all' && req.access.branchScope !== 'all') {
      return { error: `The role "${role.name}" covers all branches. You cannot give it.` };
    }
  }

  let code = String(branchCode || '').toUpperCase().trim();
  if (!req.access.isOwner && req.access.branchScope !== 'all') code = req.access.branchCode; // own branch only
  if (role.branchScope === 'own' && !code) return { error: 'Please choose a branch for this role.' };
  if (code && !(await branchExists(code))) return { error: `Branch ${code} does not exist. Create it first.` };

  return { role, branchCode: code, canGrant: Boolean(canGrant) };
};

/** POST /api/admin/staff */
export const createStaff = async (req, res) => {
  try {
    const body = req.body || {};
    const name = cleanText(String(body.name || '')).slice(0, 80);
    const email = String(body.email || '').toLowerCase().trim().slice(0, 120);
    const phone = cleanPhone(body.phone);
    const password = String(body.password || '');

    if (name.length < 2) return fail(res, 400, 'Name is required.');
    if (!EMAIL_RE.test(email)) return fail(res, 400, 'Please enter a valid email (used to log in).');
    if (phone && !/^[6-9]\d{9}$/.test(phone)) return fail(res, 400, 'Please enter a valid 10-digit mobile number.');
    if (password.length < 8) return fail(res, 400, 'Password must be at least 8 characters.');
    if (await Admin.exists({ email })) return fail(res, 409, 'An account with this email already exists.');

    const grant = await validateGrant(req, body);
    if (grant.error) return fail(res, 403, grant.error);

    const staff = await Admin.create({
      name,
      email,
      phone,
      password: await bcrypt.hash(password, 12),
      loginPasswordEnc: sealSecret(password),
      passwordSetBy: 'admin',
      role: 'Staff',
      roleId: grant.role._id,
      branchCode: grant.branchCode,
      canGrant: grant.canGrant,
      createdBy: req.admin._id,
      isActive: true
    });

    await recordAuditLog({
      action: 'STAFF_CREATE',
      admin: req.admin,
      targetType: 'Admin',
      targetId: staff._id,
      details: { name, email, role: grant.role.name, branchCode: grant.branchCode, canGrant: grant.canGrant },
      req
    });
    return res.status(201).json({ success: true, message: `${name} can now log in.`, data: publicStaff(staff) });
  } catch (error) {
    console.error('[createStaff Error]:', error.message);
    return fail(res, 500, 'Could not add staff.');
  }
};

/** PUT /api/admin/staff/:id  (role, branch, grant power, active, password reset, name/phone) */
export const updateStaff = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 400, 'Invalid staff member.');
    const staff = await Admin.findById(req.params.id);
    if (!staff) return fail(res, 404, 'Staff member not found.');
    if (staff._id.equals(req.admin._id)) return fail(res, 400, 'You cannot change your own access.');
    if (staff.role === 'Master Admin') return fail(res, 403, 'The owner account cannot be changed here.');
    const manageable = await manageableIds(req);
    if (manageable !== null && !manageable.some((id) => id.equals(staff._id))) {
      return fail(res, 403, 'You can only manage staff you (or your team) added.');
    }

    const body = req.body || {};
    const before = {
      roleId: staff.roleId, branchCode: staff.branchCode, canGrant: staff.canGrant, isActive: staff.isActive, name: staff.name, phone: staff.phone
    };
    const changes = {};
    let revokeSessions = false;

    if (body.name !== undefined) {
      const name = cleanText(String(body.name)).slice(0, 80);
      if (name.length < 2) return fail(res, 400, 'Name is required.');
      changes.name = name;
    }
    if (body.phone !== undefined) {
      const phone = cleanPhone(body.phone);
      if (phone && !/^[6-9]\d{9}$/.test(phone)) return fail(res, 400, 'Please enter a valid 10-digit mobile number.');
      changes.phone = phone;
    }

    const accessTouched = body.roleId !== undefined || body.branchCode !== undefined || body.canGrant !== undefined;
    if (accessTouched) {
      const grant = await validateGrant(req, {
        roleId: body.roleId !== undefined ? body.roleId : staff.roleId,
        branchCode: body.branchCode !== undefined ? body.branchCode : staff.branchCode,
        canGrant: body.canGrant !== undefined ? body.canGrant : staff.canGrant
      });
      if (grant.error) return fail(res, 403, grant.error);
      changes.role = 'Staff';
      changes.roleId = grant.role._id;
      changes.branchCode = grant.branchCode;
      changes.canGrant = grant.canGrant;
      revokeSessions = true;
    }

    if (body.isActive !== undefined) {
      changes.isActive = Boolean(body.isActive);
      if (!changes.isActive) revokeSessions = true;
    }

    if (body.newPassword !== undefined && body.newPassword !== '') {
      if (String(body.newPassword).length < 8) return fail(res, 400, 'New password must be at least 8 characters.');
      staff.password = await bcrypt.hash(String(body.newPassword), 12);
      staff.loginPasswordEnc = sealSecret(String(body.newPassword));
      staff.passwordSetBy = 'admin';
      staff.failedLoginAttempts = 0;
      staff.lockUntil = null;
      revokeSessions = true;
      changes.passwordReset = true;
    }

    const { passwordReset, ...fields } = changes;
    Object.assign(staff, fields);
    if (revokeSessions) staff.tokenVersion = (staff.tokenVersion || 0) + 1;
    await staff.save();

    const affected = changes.isActive === false ? (await getDescendantIds(staff._id)).length : 0;
    await recordAuditLog({
      action: changes.isActive === false ? 'STAFF_DEACTIVATE' : 'STAFF_UPDATE',
      admin: req.admin,
      targetType: 'Admin',
      targetId: staff._id,
      details: { email: staff.email, before, after: { ...fields, passwordReset: Boolean(passwordReset) }, downlineBlocked: affected },
      req
    });

    const access = await resolveAccess(staff);
    return res.json({
      success: true,
      message: changes.isActive === false
        ? `Access withdrawn.${affected ? ` ${affected} staff added by them are blocked too.` : ''}`
        : 'Saved.',
      data: publicStaff(staff, { permissions: access.permissions, blocked: access.blocked })
    });
  } catch (error) {
    console.error('[updateStaff Error]:', error.message);
    return fail(res, 500, 'Could not save staff member.');
  }
};

/** DELETE /api/admin/staff/:id */
export const deleteStaff = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 400, 'Invalid staff member.');
    const staff = await Admin.findById(req.params.id);
    if (!staff) return fail(res, 404, 'Staff member not found.');
    if (staff._id.equals(req.admin._id)) return fail(res, 400, 'You cannot delete your own account.');
    if (staff.role === 'Master Admin') return fail(res, 403, 'The owner account cannot be deleted.');
    const manageable = await manageableIds(req);
    if (manageable !== null && !manageable.some((id) => id.equals(staff._id))) {
      return fail(res, 403, 'You can only delete staff you (or your team) added.');
    }
    const addedBelow = await Admin.countDocuments({ createdBy: staff._id });
    if (addedBelow) return fail(res, 400, `${addedBelow} staff member(s) were added by them. Withdraw or reassign those first.`);

    await staff.deleteOne();
    await recordAuditLog({ action: 'STAFF_DELETE', admin: req.admin, targetType: 'Admin', targetId: staff._id, details: { name: staff.name, email: staff.email }, req });
    return res.json({ success: true, message: `${staff.name} has been deleted.` });
  } catch (error) {
    console.error('[deleteStaff Error]:', error.message);
    return fail(res, 500, 'Could not delete staff member.');
  }
};

// ---------------------------------------------------------------------------
// AUDIT LOG
// ---------------------------------------------------------------------------

/** GET /api/admin/audit-logs?action=&q=&page= */
export const listAuditLogs = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const filter = {};
    if (req.query.action) filter.action = String(req.query.action);
    if (req.query.q) {
      const q = String(req.query.q).trim().slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [{ adminEmail: new RegExp(q, 'i') }, { adminName: new RegExp(q, 'i') }, { targetId: new RegExp(q, 'i') }];
    }
    // Non-owners see what they and their team did
    if (!req.access.isOwner) {
      const down = await getDescendantIds(req.admin._id);
      filter.adminId = { $in: [req.admin._id, ...down] };
    }
    const [total, logs, actions] = await Promise.all([
      AuditLog.countDocuments(filter),
      AuditLog.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      AuditLog.distinct('action')
    ]);
    return res.json({ success: true, data: logs, total, page, limit, actions });
  } catch (error) {
    console.error('[listAuditLogs Error]:', error.message);
    return fail(res, 500, 'Could not load audit logs.');
  }
};
