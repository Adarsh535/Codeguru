/**
 * ============================================================================
 * SERVICE: STAFF ACCESS (accessService.js)
 * ============================================================================
 * Works out what a logged-in admin/staff member may do:
 *   - owner ("Master Admin")  → everything, all branches
 *   - staff                   → their Role's permissions, INTERSECTED with the
 *                               access of everyone above them (createdBy chain)
 * If anyone up the chain is deactivated, the staff member has no access at all
 * ("kisi ka access band hone par uske neeche diya gaya access bhi band").
 */

import mongoose from 'mongoose';
import { Admin } from '../models/Admin.js';
import { Role } from '../models/Role.js';
import { Branch } from '../models/Branch.js';
import {
  SYSTEM_ROLES,
  fullPermissions,
  intersectPermissions,
  normalizePermissions
} from '../config/permissions.js';
import { getDefaultBranchCode } from './studentIdService.js';

const MAX_CHAIN_DEPTH = 10;

// Older accounts made before roles existed keep their old reach
const LEGACY_ADMIN_PERMISSIONS = () => {
  const all = fullPermissions();
  delete all.staff;
  delete all.branches;
  all.branches = ['view'];
  return all;
};
const LEGACY_COUNSELOR_PERMISSIONS = () =>
  normalizePermissions(SYSTEM_ROLES.find((r) => r.key === 'counsellor').permissions);

const NO_ACCESS = (reason) => ({
  isOwner: false,
  blocked: true,
  blockedReason: reason,
  permissions: {},
  branchScope: 'own',
  branchCode: '',
  canGrant: false,
  roleName: ''
});

/** Access granted by one account on its own, ignoring the people above it. */
const ownAccess = async (admin) => {
  if (admin.role === 'Master Admin') {
    return { isOwner: true, permissions: fullPermissions(), branchScope: 'all', roleName: 'Owner', canGrant: true };
  }
  if (admin.role === 'Admin') {
    return { isOwner: false, permissions: LEGACY_ADMIN_PERMISSIONS(), branchScope: 'all', roleName: 'Admin (old)', canGrant: false };
  }
  if (admin.role === 'Counselor') {
    return { isOwner: false, permissions: LEGACY_COUNSELOR_PERMISSIONS(), branchScope: 'all', roleName: 'Counselor (old)', canGrant: false };
  }
  // Staff
  const role = admin.roleId && mongoose.Types.ObjectId.isValid(admin.roleId)
    ? await Role.findById(admin.roleId).lean()
    : null;
  if (!role) return { isOwner: false, permissions: {}, branchScope: 'own', roleName: 'No role', canGrant: false };
  return {
    isOwner: false,
    permissions: normalizePermissions(role.permissions),
    branchScope: role.branchScope === 'all' ? 'all' : 'own',
    ownBatchesOnly: Boolean(role.ownBatchesOnly),
    roleKey: role.key || '',
    roleName: role.name,
    canGrant: Boolean(admin.canGrant)
  };
};

/**
 * Effective access for an Admin document.
 * @returns {{isOwner, blocked, blockedReason, permissions, branchScope, branchCode, canGrant, roleName}}
 */
export const resolveAccess = async (admin) => {
  if (!admin) return NO_ACCESS('Account not found');
  if (admin.isActive === false) return NO_ACCESS('Account is deactivated');

  const mine = await ownAccess(admin);
  let permissions = mine.permissions;
  let branchScope = mine.branchScope;
  let ownBatchesOnly = Boolean(mine.ownBatchesOnly);

  // Never more than the people above (only staff accounts have a creator chain that limits them)
  if (!mine.isOwner) {
    let parentId = admin.createdBy;
    const seen = new Set([admin._id.toString()]);
    for (let depth = 0; parentId && depth < MAX_CHAIN_DEPTH; depth += 1) {
      const key = parentId.toString();
      if (seen.has(key)) break;
      seen.add(key);
      const parent = await Admin.findById(parentId).select('name role roleId isActive createdBy canGrant').lean();
      if (!parent) break;
      if (parent.isActive === false) {
        return NO_ACCESS(`Access given by ${parent.name} has been withdrawn`);
      }
      const theirs = await ownAccess(parent);
      if (theirs.isOwner) break;
      permissions = intersectPermissions(permissions, theirs.permissions);
      if (theirs.branchScope === 'own') branchScope = 'own';
      if (theirs.ownBatchesOnly) ownBatchesOnly = true;
      parentId = parent.createdBy;
    }
  }

  return {
    isOwner: mine.isOwner,
    blocked: false,
    blockedReason: '',
    permissions,
    branchScope,
    branchCode: (admin.branchCode || '').toUpperCase(),
    canGrant: mine.isOwner ? true : mine.canGrant,
    roleName: mine.roleName,
    roleKey: mine.roleKey || '',
    // Teacher-type access: only own batches and their students
    ownBatchesOnly: mine.isOwner ? false : ownBatchesOnly
  };
};

export const can = (access, module, action = 'view') =>
  Boolean(access && !access.blocked && (access.isOwner || (access.permissions?.[module] || []).includes(action)));

/**
 * Mongo filter limiting a query to the staff member's branch.
 * Records saved before branches existed (no code) belong to the default branch.
 */
export const branchFilter = (access, field = 'branchCode') => {
  if (!access || access.isOwner || access.branchScope === 'all') return {};
  const code = access.branchCode;
  if (!code) return { [field]: '__none__' };
  const codes = [code];
  if (code === getDefaultBranchCode()) codes.push('', null);
  return { [field]: { $in: codes } };
};

/** True when a record with this branch code is inside the staff member's reach. */
export const inBranch = (access, recordBranchCode) => {
  if (!access || access.isOwner || access.branchScope === 'all') return true;
  const code = (recordBranchCode || '').toUpperCase();
  if (!access.branchCode) return false;
  if (code === access.branchCode) return true;
  return !code && access.branchCode === getDefaultBranchCode();
};

/** All staff created (directly or further down) by this admin. */
export const getDescendantIds = async (adminId) => {
  const out = [];
  let frontier = [adminId];
  for (let depth = 0; frontier.length && depth < MAX_CHAIN_DEPTH; depth += 1) {
    const children = await Admin.find({ createdBy: { $in: frontier } }).select('_id').lean();
    frontier = children.map((c) => c._id).filter((id) => !out.some((o) => o.equals(id)));
    out.push(...frontier);
  }
  return out;
};

/** Create the built-in roles once (never overwrites the owner's edits). */
export const ensureSystemRoles = async () => {
  for (const r of SYSTEM_ROLES) {
    await Role.updateOne(
      { key: r.key },
      {
        $setOnInsert: {
          key: r.key,
          name: r.name,
          description: r.description,
          permissions: normalizePermissions(r.permissions),
          branchScope: r.branchScope,
          ownBatchesOnly: Boolean(r.ownBatchesOnly),
          isSystem: true
        }
      },
      { upsert: true }
    );
  }
  // Roles saved before "own batches only" existed: the built-in Teacher role gets it once
  await Role.updateOne({ key: 'teacher', ownBatchesOnly: { $exists: false } }, { $set: { ownBatchesOnly: true } });
};

export const branchExists = async (code) =>
  Boolean(code && await Branch.exists({ code: String(code).toUpperCase() }));
