/**
 * ============================================================================
 * CONTROLLER: COUNSELLOR REPORTS (counsellorReportController.js)
 * ============================================================================
 *   GET /api/leads/reports/talks?from=YYYY-MM-DD&to=YYYY-MM-DD&by=<adminId>&q=&branch=
 *
 * Every talk a counsellor saved on a lead (what the student said, call result,
 * status change), newest first, plus a per-counsellor summary.
 *
 * Who sees what:
 *   - owner (Master Admin) and branch managers (staff view): every counsellor's reports
 *   - everyone else (counsellor, calling team): only the reports they sent
 */

import mongoose from 'mongoose';
import { Lead, CALL_STATUSES } from '../../models/Lead.js';
import { can, branchFilter } from '../../services/accessService.js';
import { fail, istToday, isDateKey, searchRegex } from '../../services/opsHelpers.js';
import { getDefaultBranchCode } from '../../services/studentIdService.js';

const MAX_ROWS = 500;
const MAX_DAYS = 92;

export const seesAllReports = (access) => Boolean(access?.isOwner || can(access, 'staff', 'view'));

const istStart = (key) => new Date(`${key}T00:00:00+05:30`);

export const getTalkReport = async (req, res) => {
  try {
    const access = req.access || {};
    const all = seesAllReports(access);
    const today = istToday();
    const to = isDateKey(req.query.to) ? req.query.to : today;
    const from = isDateKey(req.query.from) ? req.query.from : to;
    const start = istStart(from);
    const end = new Date(istStart(to).getTime() + 24 * 3600 * 1000);
    if (end <= start) return fail(res, 400, 'The start date must be before the end date');
    if (end - start > MAX_DAYS * 24 * 3600 * 1000) return fail(res, 400, `Choose at most ${MAX_DAYS} days`);

    // Branch: own branch for branch staff; owner / all-branch roles may pick one
    let branch = branchFilter(access);
    const wanted = String(req.query.branch || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (wanted && (access.isOwner || access.branchScope === 'all')) {
      branch = { branchCode: wanted === getDefaultBranchCode() ? { $in: [wanted, '', null] } : wanted };
    }

    // Whose reports
    let byFilter = {};
    if (!all) {
      byFilter = { 'calls.by': req.admin._id };
    } else if (req.query.by && mongoose.isValidObjectId(req.query.by)) {
      byFilter = { 'calls.by': new mongoose.Types.ObjectId(String(req.query.by)) };
    }

    const leadMatch = { ...branch, 'calls.at': { $gte: start, $lt: end } };
    const rx = searchRegex(req.query.q);
    if (rx) leadMatch.$or = [{ name: rx }, { phone: rx }, { leadId: rx }, { course: rx }, { 'calls.note': rx }, { 'calls.byName': rx }];

    const rows = await Lead.aggregate([
      { $match: leadMatch },
      { $unwind: '$calls' },
      { $match: { 'calls.at': { $gte: start, $lt: end }, ...byFilter } },
      { $sort: { 'calls.at': -1 } },
      { $limit: 5000 },
      {
        $project: {
          _id: 0,
          leadId: '$_id',
          leadCode: '$leadId',
          name: 1, phone: 1, course: 1, branchCode: 1,
          currentStatus: '$status',
          at: '$calls.at', by: '$calls.by', byName: '$calls.byName',
          result: '$calls.status', note: '$calls.note', followUpAt: '$calls.followUpAt',
          fromStatus: '$calls.fromStatus', leadStatus: '$calls.leadStatus'
        }
      }
    ]);

    // Summary per counsellor
    const people = new Map();
    for (const r of rows) {
      const key = String(r.by || r.byName || 'unknown');
      if (!people.has(key)) {
        people.set(key, { id: r.by || null, name: r.byName || 'Staff', reports: 0, students: new Set(), byResult: {}, enrolled: 0, statusChanges: 0, lastAt: r.at });
      }
      const p = people.get(key);
      const isTalk = Boolean(r.note || r.result);
      if (isTalk) p.reports += 1;
      p.students.add(String(r.leadId));
      if (r.result) p.byResult[r.result] = (p.byResult[r.result] || 0) + 1;
      if (r.leadStatus) p.statusChanges += 1;
      if (r.leadStatus === 'Enrolled') p.enrolled += 1;
    }
    const summary = [...people.values()]
      .map((p) => ({ ...p, students: p.students.size }))
      .sort((a, b) => b.reports - a.reports || a.name.localeCompare(b.name));

    const totals = summary.reduce((t, p) => {
      t.reports += p.reports; t.enrolled += p.enrolled; t.statusChanges += p.statusChanges;
      Object.entries(p.byResult).forEach(([k, n]) => { t.byResult[k] = (t.byResult[k] || 0) + n; });
      return t;
    }, { reports: 0, enrolled: 0, statusChanges: 0, byResult: {}, students: new Set(rows.map((r) => String(r.leadId))).size });

    return res.json({
      success: true,
      seesAll: all,
      from, to,
      results: CALL_STATUSES.map(({ key, label }) => ({ key, label })),
      summary,
      totals,
      truncated: rows.length > MAX_ROWS,
      data: rows.slice(0, MAX_ROWS)
    });
  } catch (error) {
    console.error('[getTalkReport Error]:', error.message);
    return fail(res, 500, 'Failed to load counsellor reports');
  }
};
