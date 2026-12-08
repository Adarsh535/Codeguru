/**
 * ============================================================================
 * SERVICE: SHARED HELPERS FOR PORTAL MODULES (opsHelpers.js)
 * ============================================================================
 * Small helpers every module controller uses, so numbering, dates, branch
 * rules and errors work the same way everywhere.
 */

import mongoose from 'mongoose';
import { Counter } from '../models/Counter.js';
import { Branch } from '../models/Branch.js';
import { getDefaultBranchCode } from './studentIdService.js';
import { branchFilter, inBranch } from './accessService.js';

export const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ''));

export const fail = (res, status, message, extra = {}) =>
  res.status(status).json({ success: false, message, ...extra });

/** Today in India as YYYY-MM-DD */
export const istToday = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
export const isDateKey = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

/** Next running number for a key, e.g. nextSeq('admission:AYD') → 7 */
export const nextSeq = async (key) => {
  const c = await Counter.findByIdAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true }
  );
  return c.seq;
};
export const pad = (n, w = 4) => String(n).padStart(w, '0');

/** Rupees as a whole number ≥ 0 (accepts "12,500" or 12500.4) */
export const toRupees = (v) => {
  const n = Math.round(Number(String(v ?? '').replace(/[^0-9.]/g, '')) || 0);
  return n < 0 ? 0 : n;
};

/**
 * The branch a new record belongs to:
 * staff tied to one branch always write into their own branch;
 * owner / all-branch roles may choose (falls back to the default branch).
 */
export const pickBranch = (req, requested) => {
  const access = req.access || {};
  if (!access.isOwner && access.branchScope !== 'all') return access.branchCode || '';
  const code = String(requested || '').toUpperCase().trim();
  return code || getDefaultBranchCode();
};

export const scope = (req, field = 'branchCode') => branchFilter(req.access, field);
export const canSeeBranch = (req, code) => inBranch(req.access, code);

export const getBranch = (code) => Branch.findOne({ code: String(code || '').toUpperCase() }).lean();

export const staffName = (req) => req.admin?.name || 'Staff';

/** Escape user text for a case-insensitive regex search */
export const searchRegex = (q) =>
  new RegExp(String(q || '').trim().slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

export const pageParams = (req, def = 25) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || def));
  return { page, limit, skip: (page - 1) * limit };
};
