/**
 * ============================================================================
 * SERVICE: LEAD AUTO-ASSIGN (leadAssignService.js)
 * ============================================================================
 * New enquiries are given to the branch's callers one after another
 * (round-robin). Callers = active staff with the "Calling Team" role; if a
 * branch has none, its counsellors take the calls. No callers → unassigned.
 */

import { Admin } from '../models/Admin.js';
import { Role } from '../models/Role.js';
import { nextSeq } from './opsHelpers.js';
import { getDefaultBranchCode } from './studentIdService.js';

const CALLER_ROLE_ORDER = ['caller', 'counsellor'];

/** Branch code a lead belongs to ('' means the default branch) */
export const leadBranch = (lead) => (lead?.branchCode || '').toUpperCase() || getDefaultBranchCode();

/** Active callers of a branch, in a stable order. */
export const branchCallers = async (branchCode) => {
  const code = (branchCode || '').toUpperCase() || getDefaultBranchCode();
  const roles = await Role.find({ key: { $in: CALLER_ROLE_ORDER } }).select('_id key').lean();
  for (const key of CALLER_ROLE_ORDER) {
    const role = roles.find((r) => r.key === key);
    if (!role) continue;
    const branchCodes = code === getDefaultBranchCode() ? [code, ''] : [code];
    const staff = await Admin.find({
      roleId: role._id, isActive: { $ne: false }, branchCode: { $in: branchCodes }
    }).select('_id name').sort({ _id: 1 }).lean();
    if (staff.length) return staff;
  }
  return [];
};

/**
 * Gives the lead to the next caller of its branch. Saves nothing: sets the
 * fields on the lead document and returns the chosen caller (or null).
 */
export const pickNextCaller = async (lead) => {
  const code = leadBranch(lead);
  const callers = await branchCallers(code);
  if (!callers.length) return null;
  const n = await nextSeq(`lead-rr:${code}`);
  return callers[(n - 1) % callers.length];
};

export const applyAssignment = (lead, caller) => {
  lead.assignedTo = caller ? caller._id : null;
  lead.assignedName = caller ? caller.name : '';
  lead.assignedAt = caller ? new Date() : null;
};

/** Assign a freshly saved lead in the background; never throws. */
export const autoAssignLead = async (lead) => {
  try {
    if (!lead || lead.assignedTo) return null;
    const caller = await pickNextCaller(lead);
    if (!caller) return null;
    applyAssignment(lead, caller);
    await lead.save();
    return caller;
  } catch (err) {
    console.warn('[autoAssignLead] skipped:', err.message);
    return null;
  }
};
