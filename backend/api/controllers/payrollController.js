/**
 * ============================================================================
 * CONTROLLER: STAFF SALARY / PAYROLL (payrollController.js)        module: payroll
 * ============================================================================
 * Flow: salary setup → "Generate" month (attendance → deductions) → admin adds bonus / advance
 *       recovery → Approve (locks amounts, staff can see it) → Pay (full or part, receipt no.)
 *
 * Staff (every logged-in staff member):
 *   GET  /api/payroll/me                     my salary, my slips (approved / paid only), advances
 *   POST /api/payroll/me/slips/:id/query     { text }  question about a slip
 *   GET  /api/payroll/slips/:id              slip + payments (own slip, or payroll:view)
 *   GET  /api/payroll/advances/:id           advance receipt (own, or payroll:view)
 * Admin (owner, or roles with "Staff Salary" permission; never their own salary):
 *   GET  /api/payroll/config     PUT /api/payroll/config  (edit)
 *   GET  /api/payroll/staff                 staff + salary setup + advance due
 *   PUT  /api/payroll/staff/:adminId        salary setup                                   (edit)
 *   GET  /api/payroll/month?month=YYYY-MM   slips of the month + totals
 *   POST /api/payroll/month/generate        { month, adminIds? } create / recalculate drafts (add)
 *   PUT  /api/payroll/slips/:id             { bonus, bonusNote, advanceRecovery, otherDeduction, otherNote } (edit, draft)
 *   POST /api/payroll/slips/:id/approve     (edit)    POST /api/payroll/slips/:id/reopen (edit, nothing paid)
 *   DELETE /api/payroll/slips/:id           draft only (delete)
 *   POST /api/payroll/slips/:id/pay         { amount, date, mode, reference, note }       (edit)
 *   DELETE /api/payroll/slips/:id/payments/:paymentId                                     (delete)
 *   POST /api/payroll/slips/:id/reply       { reply }                                     (edit)
 *   GET  /api/payroll/advances?adminId=     POST /api/payroll/advances (add)   DELETE /api/payroll/advances/:id (delete)
 */

import mongoose from 'mongoose';
import { SalaryProfile, PayrollConfig, Payslip, SalaryAdvance, PAY_MODES } from '../../models/Payroll.js';
import { StaffAttendance } from '../../models/StaffAttendance.js';
import { Admin } from '../../models/Admin.js';
import { can, branchFilter, inBranch } from '../../services/accessService.js';
import { recordAuditLog } from '../../services/auditService.js';
import { broadcastRealtimeEvent } from '../../services/realtimeService.js';
import { cleanText } from '../../utils/sanitizeInput.js';
import { fail, istToday, isDateKey, isId, nextSeq, pad, getBranch, staffName } from '../../services/opsHelpers.js';
import { getDefaultBranchCode } from '../../services/studentIdService.js';
import { getConfig as getAttendanceConfig, monthDays, offReason, closeOpenDays, staffInReach } from './staffAttendanceController.js';
import { amountInWords } from './financeController.js';
import { addSalaryExpense, addAdvanceExpense, removeSalaryExpense } from '../../services/salaryExpenseService.js';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const text = (v, max = 300) => cleanText(String(v ?? '')).trim().slice(0, max);
const rupee = (v) => {
  const n = Math.round(Number(String(v ?? '').replace(/[^0-9.-]/g, '')) || 0);
  return n < 0 ? 0 : n;
};
const may = (req, action) => can(req.access, 'payroll', action);
const isSelf = (req, adminId) => String(adminId) === String(req.admin._id);
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthLabel = (m) => (MONTH_RE.test(m || '') ? `${MONTH_NAMES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}` : m);

const getPayrollConfig = async () => {
  let c = await PayrollConfig.findOne({ key: 'default' }).lean();
  if (!c) c = (await PayrollConfig.create({ key: 'default' })).toObject();
  return c;
};
const publicPayrollConfig = (c) => ({
  lateCount: c.lateCount, lateDeductDays: c.lateDeductDays, payDay: c.payDay, updatedByName: c.updatedByName || ''
});

const publicProfile = (p) => (p ? {
  monthlySalary: p.monthlySalary || 0,
  allowance: p.allowance || 0,
  fixedDeduction: p.fixedDeduction || 0,
  fixedDeductionLabel: p.fixedDeductionLabel || '',
  paidLeavesPerMonth: p.paidLeavesPerMonth ?? 1,
  effectiveFrom: p.effectiveFrom || '',
  joinedOn: p.joinedOn || '',
  payMode: p.payMode || 'bank',
  payNote: p.payNote || '',
  history: (p.history || []).slice(-12).reverse(),
  updatedByName: p.updatedByName || '',
  updatedAt: p.updatedAt
} : null);

const publicSlip = (s) => ({
  id: s._id,
  adminId: s.adminId,
  month: s.month,
  monthLabel: monthLabel(s.month),
  slipNo: s.slipNo || '',
  name: s.name,
  roleName: s.roleName,
  branchCode: s.branchCode,
  monthlySalary: s.monthlySalary,
  allowance: s.allowance,
  gross: s.gross,
  daysInMonth: s.daysInMonth,
  workingDays: s.workingDays,
  offDays: s.offDays,
  counts: s.counts,
  paidLeaves: s.paidLeaves,
  paidLeaveUsed: s.paidLeaveUsed,
  latePenaltyDays: s.latePenaltyDays,
  lopDays: s.lopDays,
  perDay: s.perDay,
  attendanceDeduction: s.attendanceDeduction,
  fixedDeduction: s.fixedDeduction,
  fixedDeductionLabel: s.fixedDeductionLabel,
  bonus: s.bonus,
  bonusNote: s.bonusNote,
  advanceRecovery: s.advanceRecovery,
  otherDeduction: s.otherDeduction,
  otherNote: s.otherNote,
  net: s.net,
  paidAmount: s.paidAmount,
  balance: Math.max(0, (s.net || 0) - (s.paidAmount || 0)),
  status: s.status,
  monthComplete: s.monthComplete,
  calculatedAt: s.calculatedAt,
  generatedByName: s.generatedByName,
  approvedByName: s.approvedByName,
  approvedAt: s.approvedAt,
  payments: (s.payments || []).map((p) => ({
    id: p._id, receiptNo: p.receiptNo, amount: p.amount, date: p.date, mode: p.mode,
    reference: p.reference, note: p.note, paidByName: p.paidByName, at: p.at
  })),
  query: s.query?.text ? s.query : null
});

const publicAdvance = (a, recoveredTotal = null) => ({
  id: a._id, adminId: a.adminId, name: a.name, branchCode: a.branchCode, receiptNo: a.receiptNo,
  amount: a.amount, date: a.date, mode: a.mode, reference: a.reference, note: a.note,
  givenByName: a.givenByName, createdAt: a.createdAt,
  ...(recoveredTotal !== null ? { recoveredTotal } : {})
});

/** Advance still to be recovered (advances − recovery in approved / paid slips) */
const advanceDue = async (adminId, exceptSlipId = null) => {
  const [given, recovered] = await Promise.all([
    SalaryAdvance.aggregate([{ $match: { adminId } }, { $group: { _id: null, n: { $sum: '$amount' } } }]),
    Payslip.aggregate([
      { $match: { adminId, status: { $ne: 'draft' }, ...(exceptSlipId ? { _id: { $ne: exceptSlipId } } : {}) } },
      { $group: { _id: null, n: { $sum: '$advanceRecovery' } } }
    ])
  ]);
  const g = given[0]?.n || 0;
  const r = recovered[0]?.n || 0;
  return { given: g, recovered: r, due: Math.max(0, g - r) };
};

const computeNet = (s) => {
  s.net = Math.max(0, (s.gross || 0) - (s.attendanceDeduction || 0) - (s.fixedDeduction || 0)
    + (s.bonus || 0) - (s.advanceRecovery || 0) - (s.otherDeduction || 0));
  return s.net;
};

/**
 * Attendance of one month → working days, loss-of-pay days and deduction.
 * Paid: present, late, off days (Sunday / holiday), paid leaves, days before attendance started,
 * days not reached yet. Cut: absent, half day (½), extra leaves, days before joining, late rule.
 */
const calculate = ({ staff, profile, attCfg, payCfg, month, recs, today }) => {
  const recOf = new Map(recs.map((r) => [r.day, r]));
  const counts = { present: 0, late: 0, half_day: 0, leave: 0, absent: 0, notJoined: 0, untracked: 0, upcoming: 0 };
  let workingDays = 0;
  let offDays = 0;
  const days = monthDays(month);
  const joined = profile.joinedOn || staff.joinedDay || '';
  for (const d of days) {
    const r = recOf.get(d);
    if (offReason(attCfg, d) || r?.status === 'holiday') { offDays += 1; continue; }
    workingDays += 1;
    if (joined && d < joined) { counts.notJoined += 1; continue; }
    if (r && counts[r.status] !== undefined) { counts[r.status] += 1; continue; }
    if (d >= today) { counts.upcoming += 1; continue; }
    if (attCfg.startedOn && d < attCfg.startedOn) { counts.untracked += 1; continue; }
    counts.absent += 1;
  }
  const paidLeaves = profile.paidLeavesPerMonth ?? 1;
  const paidLeaveUsed = Math.min(counts.leave, paidLeaves);
  const extraLeave = counts.leave - paidLeaveUsed;
  const latePenaltyDays = payCfg.lateCount > 0 && payCfg.lateDeductDays > 0
    ? Math.floor(counts.late / payCfg.lateCount) * payCfg.lateDeductDays : 0;
  const lopDays = counts.absent + counts.half_day * 0.5 + extraLeave + counts.notJoined + latePenaltyDays;
  const gross = (profile.monthlySalary || 0) + (profile.allowance || 0);
  const perDay = workingDays ? gross / workingDays : 0;
  return {
    monthlySalary: profile.monthlySalary || 0,
    allowance: profile.allowance || 0,
    gross,
    daysInMonth: days.length,
    workingDays,
    offDays,
    counts,
    paidLeaves,
    paidLeaveUsed,
    latePenaltyDays,
    lopDays,
    perDay: Math.round(perDay * 100) / 100,
    attendanceDeduction: Math.min(gross, Math.round(perDay * lopDays)),
    fixedDeduction: profile.fixedDeduction || 0,
    fixedDeductionLabel: profile.fixedDeduction ? (profile.fixedDeductionLabel || 'Fixed deduction') : '',
    monthComplete: month < today.slice(0, 7)
  };
};

/** Slip the caller may manage (branch reach), or null */
const manageSlip = async (req, id) => {
  if (!isId(id)) return null;
  const s = await Payslip.findById(id);
  if (!s || !inBranch(req.access, s.branchCode)) return null;
  return s;
};

const ownSalaryBlocked = (req, adminId) => !req.access.isOwner && isSelf(req, adminId);

// ---------------------------------------------------------------------------
// CONFIG
// ---------------------------------------------------------------------------

export const getConfig = async (req, res) => {
  try {
    return res.json({ success: true, data: publicPayrollConfig(await getPayrollConfig()) });
  } catch (error) {
    console.error('[payroll getConfig Error]:', error.message);
    return fail(res, 500, 'Could not load salary rules');
  }
};

export const updateConfig = async (req, res) => {
  try {
    const b = req.body || {};
    const set = { updatedByName: staffName(req) };
    if (b.lateCount !== undefined) {
      const n = parseInt(b.lateCount, 10);
      if (!(n >= 0 && n <= 31)) return fail(res, 400, 'Late count must be 0 to 31 (0 = no late cut)');
      set.lateCount = n;
    }
    if (b.lateDeductDays !== undefined) {
      const n = Number(b.lateDeductDays);
      if (![0, 0.5, 1].includes(n)) return fail(res, 400, 'Late cut must be 0, ½ or 1 day');
      set.lateDeductDays = n;
    }
    if (b.payDay !== undefined) {
      const n = parseInt(b.payDay, 10);
      if (!(n >= 1 && n <= 28)) return fail(res, 400, 'Pay date must be 1 to 28');
      set.payDay = n;
    }
    await getPayrollConfig();
    const c = await PayrollConfig.findOneAndUpdate({ key: 'default' }, { $set: set }, { returnDocument: 'after' }).lean();
    await recordAuditLog({ action: 'SALARY_PROFILE', admin: req.admin, targetType: 'Settings', targetId: 'payroll-rules', details: set, req });
    broadcastRealtimeEvent('payroll_updated');
    return res.json({ success: true, message: 'Salary rules saved', data: publicPayrollConfig(c) });
  } catch (error) {
    console.error('[payroll updateConfig Error]:', error.message);
    return fail(res, 500, 'Could not save salary rules');
  }
};

// ---------------------------------------------------------------------------
// SALARY SETUP
// ---------------------------------------------------------------------------

export const listStaffSalaries = async (req, res) => {
  try {
    const staff = await staffInReach(req.access);
    const ids = staff.map((s) => s.id);
    const [profiles, advances, recovered] = await Promise.all([
      SalaryProfile.find({ adminId: { $in: ids } }).lean(),
      SalaryAdvance.aggregate([{ $match: { adminId: { $in: staff.map((s) => toId(s.id)) } } }, { $group: { _id: '$adminId', n: { $sum: '$amount' } } }]),
      Payslip.aggregate([{ $match: { adminId: { $in: staff.map((s) => toId(s.id)) }, status: { $ne: 'draft' } } }, { $group: { _id: '$adminId', n: { $sum: '$advanceRecovery' } } }])
    ]);
    const pOf = new Map(profiles.map((p) => [String(p.adminId), p]));
    const gOf = new Map(advances.map((a) => [String(a._id), a.n]));
    const rOf = new Map(recovered.map((a) => [String(a._id), a.n]));
    const data = staff.map((s) => ({
      ...s,
      isSelf: isSelf(req, s.id),
      profile: publicProfile(pOf.get(s.id)),
      advanceDue: Math.max(0, (gOf.get(s.id) || 0) - (rOf.get(s.id) || 0))
    }));
    const monthlyTotal = data.reduce((n, s) => n + (s.profile ? s.profile.monthlySalary + s.profile.allowance : 0), 0);
    return res.json({ success: true, data, monthlyTotal });
  } catch (error) {
    console.error('[listStaffSalaries Error]:', error.message);
    return fail(res, 500, 'Could not load staff salaries');
  }
};

const toId = (v) => new mongoose.Types.ObjectId(String(v));

export const saveSalaryProfile = async (req, res) => {
  try {
    const { adminId } = req.params;
    if (!isId(adminId)) return fail(res, 404, 'Staff not found');
    if (ownSalaryBlocked(req, adminId)) return fail(res, 403, 'You cannot change your own salary');
    const staff = await Admin.findById(adminId).select('name role branchCode isActive').lean();
    if (!staff || staff.role === 'Master Admin') return fail(res, 404, 'Staff not found');
    if (!inBranch(req.access, staff.branchCode)) return fail(res, 404, 'Staff not found');

    const b = req.body || {};
    const monthlySalary = rupee(b.monthlySalary);
    if (monthlySalary < 1 || monthlySalary > 1000000) return fail(res, 400, 'Monthly salary must be between ₹1 and ₹10,00,000');
    const allowance = rupee(b.allowance);
    const fixedDeduction = rupee(b.fixedDeduction);
    if (allowance > 1000000 || fixedDeduction > monthlySalary + allowance) return fail(res, 400, 'Fixed deduction cannot be more than the salary');
    const paidLeaves = b.paidLeavesPerMonth === undefined || b.paidLeavesPerMonth === '' ? 1 : Number(b.paidLeavesPerMonth);
    if (!(paidLeaves >= 0 && paidLeaves <= 10)) return fail(res, 400, 'Paid leaves must be 0 to 10 a month');
    const effectiveFrom = MONTH_RE.test(String(b.effectiveFrom || '')) ? b.effectiveFrom : istToday().slice(0, 7);
    const payMode = PAY_MODES.includes(b.payMode) ? b.payMode : 'bank';
    const joinedOn = b.joinedOn ? String(b.joinedOn).slice(0, 10) : '';
    if (joinedOn && (!isDateKey(joinedOn) || joinedOn > istToday())) return fail(res, 400, 'Joining date is not valid');

    let p = await SalaryProfile.findOne({ adminId });
    const before = p ? { monthlySalary: p.monthlySalary, allowance: p.allowance, fixedDeduction: p.fixedDeduction } : null;
    if (!p) p = new SalaryProfile({ adminId });
    const changed = !before || before.monthlySalary !== monthlySalary || before.allowance !== allowance || before.fixedDeduction !== fixedDeduction;
    Object.assign(p, {
      monthlySalary, allowance, fixedDeduction,
      fixedDeductionLabel: text(b.fixedDeductionLabel, 40) || 'PF / TDS',
      paidLeavesPerMonth: Math.round(paidLeaves * 2) / 2,
      effectiveFrom, joinedOn, payMode, payNote: text(b.payNote, 120),
      updatedByName: staffName(req)
    });
    if (changed) p.history.push({ monthlySalary, allowance, fixedDeduction, effectiveFrom, changedByName: staffName(req) });
    await p.save();
    await recordAuditLog({
      action: 'SALARY_PROFILE', admin: req.admin, targetType: 'Admin', targetId: String(adminId),
      details: { name: staff.name, from: before, to: { monthlySalary, allowance, fixedDeduction }, effectiveFrom }, req
    });
    broadcastRealtimeEvent('payroll_updated');
    return res.json({ success: true, message: `Salary saved for ${staff.name}`, data: publicProfile(p) });
  } catch (error) {
    console.error('[saveSalaryProfile Error]:', error.message);
    return fail(res, 500, 'Could not save salary');
  }
};

// ---------------------------------------------------------------------------
// MONTH SHEET
// ---------------------------------------------------------------------------

export const getMonth = async (req, res) => {
  try {
    const today = istToday();
    const month = MONTH_RE.test(String(req.query.month || '')) ? req.query.month : today.slice(0, 7);
    const [staff, slips] = await Promise.all([
      staffInReach(req.access),
      Payslip.find({ month, ...branchFilter(req.access) }).sort({ name: 1 }).lean()
    ]);
    const profiles = await SalaryProfile.find({ adminId: { $in: staff.map((s) => s.id) } }).select('adminId monthlySalary allowance').lean();
    const hasSalary = new Set(profiles.filter((p) => p.monthlySalary > 0).map((p) => String(p.adminId)));
    const withSlip = new Set(slips.map((s) => String(s.adminId)));
    const totals = slips.reduce((t, s) => {
      t.net += s.net || 0;
      t.paid += s.paidAmount || 0;
      t.count[s.status] = (t.count[s.status] || 0) + 1;
      return t;
    }, { net: 0, paid: 0, count: { draft: 0, approved: 0, partial: 0, paid: 0 } });
    totals.pending = Math.max(0, totals.net - totals.paid);
    const queries = slips.filter((s) => s.query?.open).length;
    return res.json({
      success: true,
      month,
      monthLabel: monthLabel(month),
      today,
      monthComplete: month < today.slice(0, 7),
      isFuture: month > today.slice(0, 7),
      data: slips.map((s) => ({ ...publicSlip(s), isSelf: isSelf(req, s.adminId) })),
      notGenerated: staff.filter((s) => hasSalary.has(s.id) && !withSlip.has(s.id)).map((s) => ({ id: s.id, name: s.name, roleName: s.roleName })),
      noSalary: staff.filter((s) => !hasSalary.has(s.id)).map((s) => ({ id: s.id, name: s.name, roleName: s.roleName })),
      totals,
      openQueries: queries,
      config: publicPayrollConfig(await getPayrollConfig())
    });
  } catch (error) {
    console.error('[payroll getMonth Error]:', error.message);
    return fail(res, 500, 'Could not load the salary sheet');
  }
};

export const generateMonth = async (req, res) => {
  try {
    const b = req.body || {};
    const today = istToday();
    const month = String(b.month || '');
    if (!MONTH_RE.test(month)) return fail(res, 400, 'Month must be YYYY-MM');
    if (month > today.slice(0, 7)) return fail(res, 400, 'Salary of a future month cannot be made');
    const only = Array.isArray(b.adminIds) && b.adminIds.length ? new Set(b.adminIds.map(String)) : null;

    const attCfg = await getAttendanceConfig();
    await closeOpenDays(attCfg, branchFilter(req.access));
    const payCfg = await getPayrollConfig();
    let staff = await staffInReach(req.access);
    if (only) staff = staff.filter((s) => only.has(s.id));
    // Staff never calculate their own salary
    if (!req.access.isOwner) staff = staff.filter((s) => !isSelf(req, s.id));

    const profiles = await SalaryProfile.find({ adminId: { $in: staff.map((s) => s.id) }, monthlySalary: { $gt: 0 } }).lean();
    const pOf = new Map(profiles.map((p) => [String(p.adminId), p]));
    const recs = await StaffAttendance.find({ adminId: { $in: profiles.map((p) => p.adminId) }, day: { $regex: `^${month}` } }).lean();
    const recsOf = new Map();
    recs.forEach((r) => { const k = String(r.adminId); if (!recsOf.has(k)) recsOf.set(k, []); recsOf.get(k).push(r); });

    let created = 0; let updated = 0; let locked = 0; let skipped = 0;
    for (const s of staff) {
      const profile = pOf.get(s.id);
      if (!profile) { skipped += 1; continue; }
      let slip = await Payslip.findOne({ adminId: s.id, month });
      if (slip && slip.status !== 'draft') { locked += 1; continue; }
      const calc = calculate({ staff: s, profile, attCfg, payCfg, month, recs: recsOf.get(s.id) || [], today });
      const isNew = !slip;
      if (!slip) slip = new Payslip({ adminId: s.id, month });
      Object.assign(slip, calc, {
        name: s.name, email: s.email, roleName: s.roleName, branchCode: s.branchCode || '',
        calculatedAt: new Date(), generatedByName: staffName(req)
      });
      // Advance: recover what is due (admin can lower it before approving)
      const { due } = await advanceDue(slip.adminId, slip._id);
      const available = Math.max(0, calc.gross - calc.attendanceDeduction - calc.fixedDeduction + (slip.bonus || 0) - (slip.otherDeduction || 0));
      slip.advanceRecovery = isNew ? Math.min(due, available) : Math.min(slip.advanceRecovery || 0, due, available);
      computeNet(slip);
      await slip.save();
      if (isNew) created += 1; else updated += 1;
    }
    await recordAuditLog({
      action: 'SALARY_GENERATE', admin: req.admin, targetType: 'Payroll', targetId: month,
      details: { created, updated, locked, skipped }, req
    });
    broadcastRealtimeEvent('payroll_updated');
    const parts = [];
    if (created) parts.push(`${created} new`);
    if (updated) parts.push(`${updated} recalculated`);
    if (locked) parts.push(`${locked} already approved (not changed)`);
    if (skipped) parts.push(`${skipped} without salary setup`);
    return res.json({ success: true, message: `${monthLabel(month)}: ${parts.join(', ') || 'nothing to do'}`, created, updated, locked, skipped });
  } catch (error) {
    console.error('[generateMonth Error]:', error.message);
    return fail(res, 500, 'Could not make the salary sheet');
  }
};

export const updateSlip = async (req, res) => {
  try {
    const s = await manageSlip(req, req.params.id);
    if (!s) return fail(res, 404, 'Salary slip not found');
    if (ownSalaryBlocked(req, s.adminId)) return fail(res, 403, 'You cannot change your own salary');
    if (s.status !== 'draft') return fail(res, 409, 'Approved salary cannot be changed. Reopen it first.');
    const b = req.body || {};
    const before = { bonus: s.bonus, advanceRecovery: s.advanceRecovery, otherDeduction: s.otherDeduction };
    if (b.bonus !== undefined) s.bonus = rupee(b.bonus);
    if (b.bonusNote !== undefined) s.bonusNote = text(b.bonusNote, 120);
    if (b.otherDeduction !== undefined) s.otherDeduction = rupee(b.otherDeduction);
    if (b.otherNote !== undefined) s.otherNote = text(b.otherNote, 120);
    if (b.advanceRecovery !== undefined) {
      const { due } = await advanceDue(s.adminId, s._id);
      const v = rupee(b.advanceRecovery);
      if (v > due) return fail(res, 400, `Advance due is only ₹${due}`);
      s.advanceRecovery = v;
    }
    if (s.bonus > 1000000) return fail(res, 400, 'Bonus is too large');
    if (s.otherDeduction && !s.otherNote) return fail(res, 400, 'Please write why the other deduction is cut');
    const raw = (s.gross || 0) - (s.attendanceDeduction || 0) - (s.fixedDeduction || 0) + (s.bonus || 0) - (s.advanceRecovery || 0) - (s.otherDeduction || 0);
    if (raw < 0) return fail(res, 400, 'Deductions are more than the salary');
    computeNet(s);
    await s.save();
    await recordAuditLog({
      action: 'SALARY_EDIT', admin: req.admin, targetType: 'Payroll', targetId: `${s.month}:${s.name}`,
      details: { from: before, to: { bonus: s.bonus, advanceRecovery: s.advanceRecovery, otherDeduction: s.otherDeduction }, net: s.net }, req
    });
    broadcastRealtimeEvent('payroll_updated');
    return res.json({ success: true, message: 'Saved', data: publicSlip(s) });
  } catch (error) {
    console.error('[updateSlip Error]:', error.message);
    return fail(res, 500, 'Could not save');
  }
};

export const approveSlip = async (req, res) => {
  try {
    const s = await manageSlip(req, req.params.id);
    if (!s) return fail(res, 404, 'Salary slip not found');
    if (ownSalaryBlocked(req, s.adminId)) return fail(res, 403, 'You cannot approve your own salary');
    if (s.status !== 'draft') return fail(res, 409, 'Already approved');
    const { due } = await advanceDue(s.adminId, s._id);
    if ((s.advanceRecovery || 0) > due) return fail(res, 409, `Advance due is only ₹${due}. Recalculate this slip.`);
    if (!s.slipNo) s.slipNo = `PS-${s.month.replace('-', '')}-${pad(await nextSeq(`payslip:${s.month}`))}`;
    s.status = s.net > 0 ? 'approved' : 'paid';
    s.approvedByName = staffName(req);
    s.approvedAt = new Date();
    await s.save();
    await recordAuditLog({ action: 'SALARY_APPROVE', admin: req.admin, targetType: 'Payroll', targetId: s.slipNo, details: { name: s.name, month: s.month, net: s.net }, req });
    broadcastRealtimeEvent('payroll_updated');
    return res.json({ success: true, message: `Approved: ${s.name} ₹${s.net.toLocaleString('en-IN')}`, data: publicSlip(s) });
  } catch (error) {
    console.error('[approveSlip Error]:', error.message);
    return fail(res, 500, 'Could not approve');
  }
};

export const reopenSlip = async (req, res) => {
  try {
    const s = await manageSlip(req, req.params.id);
    if (!s) return fail(res, 404, 'Salary slip not found');
    if (ownSalaryBlocked(req, s.adminId)) return fail(res, 403, 'You cannot change your own salary');
    if (s.status === 'draft') return fail(res, 409, 'It is already open');
    if ((s.payments || []).length) return fail(res, 409, 'Salary is already (partly) paid. Delete the payments first.');
    s.status = 'draft';
    s.approvedByName = '';
    s.approvedAt = null;
    await s.save();
    await recordAuditLog({ action: 'SALARY_EDIT', admin: req.admin, targetType: 'Payroll', targetId: s.slipNo || s.month, details: { reopened: true, name: s.name }, req });
    broadcastRealtimeEvent('payroll_updated');
    return res.json({ success: true, message: 'Reopened — you can change and recalculate it now', data: publicSlip(s) });
  } catch (error) {
    console.error('[reopenSlip Error]:', error.message);
    return fail(res, 500, 'Could not reopen');
  }
};

export const deleteSlip = async (req, res) => {
  try {
    const s = await manageSlip(req, req.params.id);
    if (!s) return fail(res, 404, 'Salary slip not found');
    if (ownSalaryBlocked(req, s.adminId)) return fail(res, 403, 'You cannot change your own salary');
    if (s.status !== 'draft') return fail(res, 409, 'Only a draft (not approved) slip can be deleted');
    await s.deleteOne();
    await recordAuditLog({ action: 'SALARY_EDIT', admin: req.admin, targetType: 'Payroll', targetId: s.month, details: { deletedDraft: s.name }, req });
    broadcastRealtimeEvent('payroll_updated');
    return res.json({ success: true, message: 'Draft deleted' });
  } catch (error) {
    console.error('[deleteSlip Error]:', error.message);
    return fail(res, 500, 'Could not delete');
  }
};

const readPayment = (b, { max }) => {
  const amount = rupee(b.amount);
  if (amount < 1) return { error: 'Enter the amount paid' };
  if (max !== undefined && amount > max) return { error: `Only ₹${max.toLocaleString('en-IN')} is left to pay` };
  const date = b.date ? String(b.date).slice(0, 10) : istToday();
  if (!isDateKey(date)) return { error: 'Date must be YYYY-MM-DD' };
  if (date > istToday()) return { error: 'Payment date cannot be in the future' };
  const mode = PAY_MODES.includes(b.mode) ? b.mode : null;
  if (!mode) return { error: 'Pick how it was paid: cash, bank, UPI or cheque' };
  return { data: { amount, date, mode, reference: text(b.reference, 60), note: text(b.note, 200) } };
};

export const paySlip = async (req, res) => {
  try {
    const s = await manageSlip(req, req.params.id);
    if (!s) return fail(res, 404, 'Salary slip not found');
    if (ownSalaryBlocked(req, s.adminId)) return fail(res, 403, 'You cannot pay your own salary');
    if (s.status === 'draft') return fail(res, 409, 'Approve the salary before paying');
    const left = Math.max(0, s.net - (s.paidAmount || 0));
    if (left <= 0) return fail(res, 409, 'Salary is already fully paid');
    const { data, error } = readPayment(req.body || {}, { max: left });
    if (error) return fail(res, 400, error);
    const year = data.date.slice(0, 4);
    const receiptNo = `SAL-${year}-${pad(await nextSeq(`salary-receipt:${year}`))}`;
    s.payments.push({ ...data, receiptNo, paidByName: staffName(req) });
    s.paidAmount = (s.paidAmount || 0) + data.amount;
    s.status = s.paidAmount >= s.net ? 'paid' : 'partial';
    await s.save();
    await recordAuditLog({
      action: 'SALARY_PAY', admin: req.admin, targetType: 'Payroll', targetId: receiptNo,
      details: { name: s.name, month: s.month, amount: data.amount, mode: data.mode, reference: data.reference }, req
    });
    broadcastRealtimeEvent('payroll_updated');
    const payment = s.payments[s.payments.length - 1];
    await addSalaryExpense(s, payment).catch((e) => console.error('[salary expense Error]:', e.message));
    return res.json({
      success: true,
      message: `₹${data.amount.toLocaleString('en-IN')} paid to ${s.name}. Receipt ${receiptNo}`,
      data: publicSlip(s),
      paymentId: payment._id
    });
  } catch (error) {
    console.error('[paySlip Error]:', error.message);
    return fail(res, 500, 'Could not save the payment');
  }
};

export const deletePayment = async (req, res) => {
  try {
    const s = await manageSlip(req, req.params.id);
    if (!s) return fail(res, 404, 'Salary slip not found');
    if (ownSalaryBlocked(req, s.adminId)) return fail(res, 403, 'You cannot change your own salary');
    const p = s.payments.id(req.params.paymentId);
    if (!p) return fail(res, 404, 'Payment not found');
    const removed = { receiptNo: p.receiptNo, amount: p.amount, date: p.date };
    p.deleteOne();
    s.paidAmount = s.payments.reduce((n, x) => n + x.amount, 0);
    s.status = s.paidAmount <= 0 ? 'approved' : s.paidAmount >= s.net ? 'paid' : 'partial';
    await s.save();
    await recordAuditLog({ action: 'SALARY_PAYMENT_DELETE', admin: req.admin, targetType: 'Payroll', targetId: removed.receiptNo, details: { name: s.name, ...removed }, req });
    await removeSalaryExpense('salary', removed.receiptNo).catch((e) => console.error('[salary expense Error]:', e.message));
    broadcastRealtimeEvent('payroll_updated');
    return res.json({ success: true, message: `Payment ${removed.receiptNo} deleted`, data: publicSlip(s) });
  } catch (error) {
    console.error('[deletePayment Error]:', error.message);
    return fail(res, 500, 'Could not delete the payment');
  }
};

export const replyQuery = async (req, res) => {
  try {
    const s = await manageSlip(req, req.params.id);
    if (!s) return fail(res, 404, 'Salary slip not found');
    if (!s.query?.text) return fail(res, 400, 'There is no question on this slip');
    const reply = text(req.body?.reply, 500);
    if (reply.length < 2) return fail(res, 400, 'Write a reply');
    s.query.reply = reply;
    s.query.repliedByName = staffName(req);
    s.query.repliedAt = new Date();
    s.query.open = false;
    await s.save();
    await recordAuditLog({ action: 'SALARY_QUERY', admin: req.admin, targetType: 'Payroll', targetId: s.slipNo || s.month, details: { reply: true, name: s.name }, req });
    broadcastRealtimeEvent('payroll_updated');
    return res.json({ success: true, message: 'Reply sent', data: publicSlip(s) });
  } catch (error) {
    console.error('[replyQuery Error]:', error.message);
    return fail(res, 500, 'Could not send the reply');
  }
};

// ---------------------------------------------------------------------------
// ADVANCES
// ---------------------------------------------------------------------------

export const listAdvances = async (req, res) => {
  try {
    const filter = { ...branchFilter(req.access) };
    if (req.query.adminId) {
      if (!isId(req.query.adminId)) return fail(res, 400, 'Invalid staff');
      filter.adminId = req.query.adminId;
    }
    const rows = await SalaryAdvance.find(filter).sort({ date: -1, createdAt: -1 }).limit(300).lean();
    return res.json({ success: true, data: rows.map((a) => publicAdvance(a)) });
  } catch (error) {
    console.error('[listAdvances Error]:', error.message);
    return fail(res, 500, 'Could not load advances');
  }
};

export const giveAdvance = async (req, res) => {
  try {
    const b = req.body || {};
    if (!isId(b.adminId)) return fail(res, 400, 'Pick the staff member');
    if (ownSalaryBlocked(req, b.adminId)) return fail(res, 403, 'You cannot give an advance to yourself');
    const staff = await Admin.findById(b.adminId).select('name role branchCode isActive').lean();
    if (!staff || staff.role === 'Master Admin' || staff.isActive === false || !inBranch(req.access, staff.branchCode)) return fail(res, 404, 'Staff not found');
    const { data, error } = readPayment(b, {});
    if (error) return fail(res, 400, error);
    if (data.amount > 1000000) return fail(res, 400, 'Advance is too large');
    const year = data.date.slice(0, 4);
    const receiptNo = `ADV-${year}-${pad(await nextSeq(`salary-advance:${year}`))}`;
    const a = await SalaryAdvance.create({
      ...data, receiptNo, adminId: staff._id, name: staff.name, branchCode: staff.branchCode || '', givenByName: staffName(req)
    });
    await recordAuditLog({ action: 'SALARY_ADVANCE', admin: req.admin, targetType: 'Payroll', targetId: receiptNo, details: { name: staff.name, amount: data.amount, mode: data.mode }, req });
    await addAdvanceExpense(a).catch((e) => console.error('[advance expense Error]:', e.message));
    broadcastRealtimeEvent('payroll_updated');
    return res.status(201).json({ success: true, message: `Advance ₹${data.amount.toLocaleString('en-IN')} given to ${staff.name}. It will be cut from the next salary.`, data: publicAdvance(a) });
  } catch (error) {
    console.error('[giveAdvance Error]:', error.message);
    return fail(res, 500, 'Could not save the advance');
  }
};

export const deleteAdvance = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Advance not found');
    const a = await SalaryAdvance.findById(req.params.id);
    if (!a || !inBranch(req.access, a.branchCode)) return fail(res, 404, 'Advance not found');
    if (ownSalaryBlocked(req, a.adminId)) return fail(res, 403, 'You cannot change your own advance');
    const { due } = await advanceDue(a.adminId);
    if (due < a.amount) return fail(res, 409, 'Part of this advance is already cut from a salary. Reopen that salary first.');
    await a.deleteOne();
    await removeSalaryExpense('advance', a.receiptNo).catch((e) => console.error('[advance expense Error]:', e.message));
    await recordAuditLog({ action: 'SALARY_ADVANCE', admin: req.admin, targetType: 'Payroll', targetId: a.receiptNo, details: { deleted: true, name: a.name, amount: a.amount }, req });
    broadcastRealtimeEvent('payroll_updated');
    return res.json({ success: true, message: `Advance ${a.receiptNo} deleted` });
  } catch (error) {
    console.error('[deleteAdvance Error]:', error.message);
    return fail(res, 500, 'Could not delete the advance');
  }
};

// ---------------------------------------------------------------------------
// SLIP / RECEIPT DETAIL (own or payroll:view)
// ---------------------------------------------------------------------------

const branchInfo = async (code) => {
  const b = await getBranch(code || getDefaultBranchCode());
  return {
    title: b?.title || 'Code Guru',
    code: b?.code || code || '',
    address: [b?.address, b?.city].filter(Boolean).join(', '),
    phone: b?.phone || '',
    email: b?.email || ''
  };
};

export const getSlip = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Salary slip not found');
    const s = await Payslip.findById(req.params.id).lean();
    if (!s) return fail(res, 404, 'Salary slip not found');
    const own = isSelf(req, s.adminId);
    const manager = may(req, 'view') && inBranch(req.access, s.branchCode);
    if (!own && !manager) return fail(res, 404, 'Salary slip not found');
    if (own && !manager && s.status === 'draft') return fail(res, 404, 'Salary slip not found');
    return res.json({
      success: true,
      data: {
        ...publicSlip(s),
        isSelfBlocked: own && !req.access.isOwner,
        netInWords: amountInWords(s.net),
        payments: (s.payments || []).map((p) => ({
          id: p._id, receiptNo: p.receiptNo, amount: p.amount, amountInWords: amountInWords(p.amount), date: p.date,
          mode: p.mode, reference: p.reference, note: p.note, paidByName: p.paidByName, at: p.at
        })),
        branch: await branchInfo(s.branchCode)
      }
    });
  } catch (error) {
    console.error('[getSlip Error]:', error.message);
    return fail(res, 500, 'Could not load the salary slip');
  }
};

export const getAdvance = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Advance not found');
    const a = await SalaryAdvance.findById(req.params.id).lean();
    if (!a) return fail(res, 404, 'Advance not found');
    const own = isSelf(req, a.adminId);
    if (!own && !(may(req, 'view') && inBranch(req.access, a.branchCode))) return fail(res, 404, 'Advance not found');
    return res.json({ success: true, data: { ...publicAdvance(a), amountInWords: amountInWords(a.amount), branch: await branchInfo(a.branchCode) } });
  } catch (error) {
    console.error('[getAdvance Error]:', error.message);
    return fail(res, 500, 'Could not load the advance');
  }
};

// ---------------------------------------------------------------------------
// MY SALARY (every staff member)
// ---------------------------------------------------------------------------

export const getMySalary = async (req, res) => {
  try {
    if (req.access.isOwner) return res.json({ success: true, isOwner: true, profile: null, slips: [], advances: [] });
    const me = req.admin._id;
    const [profile, slips, advances, due, cfg] = await Promise.all([
      SalaryProfile.findOne({ adminId: me }).lean(),
      Payslip.find({ adminId: me, status: { $ne: 'draft' } }).sort({ month: -1 }).limit(24).lean(),
      SalaryAdvance.find({ adminId: me }).sort({ date: -1 }).limit(50).lean(),
      advanceDue(me),
      getPayrollConfig()
    ]);
    const today = istToday();
    const thisMonth = today.slice(0, 7);
    const prev = (() => { const [y, m] = thisMonth.split('-').map(Number); const d = new Date(Date.UTC(y, m - 2, 1)); return d.toISOString().slice(0, 7); })();
    // Latest salary to show on the dashboard: last month's (paid at the start of this month), else the newest slip
    const latest = slips.find((s) => s.month === prev) || slips[0] || null;
    const p = publicProfile(profile);
    return res.json({
      success: true,
      profile: p ? { monthlySalary: p.monthlySalary, allowance: p.allowance, fixedDeduction: p.fixedDeduction, fixedDeductionLabel: p.fixedDeductionLabel, paidLeavesPerMonth: p.paidLeavesPerMonth, effectiveFrom: p.effectiveFrom, payMode: p.payMode } : null,
      latest: latest ? publicSlip(latest) : null,
      waitingFor: !slips.some((s) => s.month === prev) ? { month: prev, monthLabel: monthLabel(prev) } : null,
      slips: slips.map(publicSlip),
      advances: advances.map((a) => publicAdvance(a)),
      advance: due,
      rules: publicPayrollConfig(cfg)
    });
  } catch (error) {
    console.error('[getMySalary Error]:', error.message);
    return fail(res, 500, 'Could not load your salary');
  }
};

export const askQuery = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Salary slip not found');
    const s = await Payslip.findById(req.params.id);
    if (!s || !isSelf(req, s.adminId) || s.status === 'draft') return fail(res, 404, 'Salary slip not found');
    const q = text(req.body?.text, 500);
    if (q.length < 5) return fail(res, 400, 'Please write your question');
    s.query = { text: q, at: new Date(), reply: '', repliedByName: '', repliedAt: null, open: true };
    await s.save();
    await recordAuditLog({ action: 'SALARY_QUERY', admin: req.admin, targetType: 'Payroll', targetId: s.slipNo || s.month, details: { asked: true }, req });
    broadcastRealtimeEvent('payroll_updated');
    return res.json({ success: true, message: 'Your question is sent to the admin', data: publicSlip(s) });
  } catch (error) {
    console.error('[askQuery Error]:', error.message);
    return fail(res, 500, 'Could not send your question');
  }
};
