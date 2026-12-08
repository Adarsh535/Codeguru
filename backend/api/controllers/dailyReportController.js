/**
 * ============================================================================
 * CONTROLLER: DAILY WORK REPORTS (dailyReportController.js)
 * ============================================================================
 *   POST /api/daily-reports            submit today's report (again = update)
 *   GET  /api/daily-reports/mine       my reports (latest 60) + today's
 *   GET  /api/daily-reports?from&to&by&role&q   all reports (Master Admin / managers)
 *   PUT  /api/daily-reports/:id/seen   mark as read (Master Admin / managers)
 *
 * Every staff member, whatever their role, can send their own daily report.
 * The owner (Master Admin) sees every report; a role with Staff & Access "view"
 * (e.g. Branch Manager) sees the reports of their branch. Others see only their own.
 */

import mongoose from 'mongoose';
import { DailyReport } from '../../models/DailyReport.js';
import { Admin } from '../../models/Admin.js';
import { Role } from '../../models/Role.js';
import { can, branchFilter } from '../../services/accessService.js';
import { broadcastRealtimeEvent } from '../../services/realtimeService.js';
import { cleanText } from '../../utils/sanitizeInput.js';
import { fail, istToday, isDateKey, searchRegex } from '../../services/opsHelpers.js';

const MAX_DAYS = 92;
const clean = (v, max) => cleanText(String(v ?? '')).trim().slice(0, max);
export const seesAllDailyReports = (access) => Boolean(access?.isOwner || can(access, 'staff', 'view'));

const publicReport = (r) => ({
  id: r._id,
  adminId: r.adminId,
  name: r.name,
  email: r.email,
  roleName: r.roleName,
  branchCode: r.branchCode,
  day: r.day,
  workDone: r.workDone,
  issues: r.issues,
  tomorrowPlan: r.tomorrowPlan,
  hoursWorked: r.hoursWorked,
  submittedAt: r.submittedAt,
  updatedAt: r.updatedAt,
  editCount: r.editCount || 0,
  seenAt: r.seenAt,
  seenByName: r.seenByName
});

/** POST /api/daily-reports */
export const submitDailyReport = async (req, res) => {
  try {
    const workDone = clean(req.body?.workDone, 3000);
    if (workDone.length < 5) return fail(res, 400, 'Please write what you did today.');
    const issues = clean(req.body?.issues, 1500);
    const tomorrowPlan = clean(req.body?.tomorrowPlan, 1500);
    let hoursWorked = null;
    if (req.body?.hoursWorked !== undefined && req.body?.hoursWorked !== '' && req.body?.hoursWorked !== null) {
      hoursWorked = Math.round(parseFloat(req.body.hoursWorked) * 2) / 2;
      if (!Number.isFinite(hoursWorked) || hoursWorked < 0 || hoursWorked > 24) return fail(res, 400, 'Hours worked must be between 0 and 24.');
    }

    const admin = req.admin;
    const day = istToday();
    const now = new Date();
    const existing = await DailyReport.findOne({ adminId: admin._id, day });
    const report = existing || new DailyReport({ adminId: admin._id, day });
    Object.assign(report, {
      name: admin.name || 'Staff',
      email: admin.email || '',
      roleName: req.access?.isOwner ? 'Master Admin' : (req.access?.roleName || ''),
      branchCode: admin.branchCode || '',
      workDone, issues, tomorrowPlan, hoursWorked,
      submittedAt: now
    });
    if (existing) {
      report.editCount = (report.editCount || 0) + 1;
      report.seenAt = null; // changed: Master Admin should read it again
      report.seenByName = '';
    }
    await report.save();

    broadcastRealtimeEvent('daily_reports_updated', { type: 'daily_reports_updated' });
    return res.status(existing ? 200 : 201).json({
      success: true,
      updated: Boolean(existing),
      message: existing ? 'Your report updated successfully' : 'Your report submitted successfully',
      data: publicReport(report)
    });
  } catch (error) {
    console.error('[submitDailyReport Error]:', error.message);
    return fail(res, 500, 'Could not submit the report. Please try again.');
  }
};

/** GET /api/daily-reports/mine */
export const getMyDailyReports = async (req, res) => {
  try {
    const rows = await DailyReport.find({ adminId: req.admin._id }).sort({ day: -1 }).limit(60).lean();
    const today = istToday();
    return res.json({
      success: true,
      today,
      todayReport: rows.find((r) => r.day === today) ? publicReport(rows.find((r) => r.day === today)) : null,
      seesAll: seesAllDailyReports(req.access),
      data: rows.map(publicReport)
    });
  } catch (error) {
    console.error('[getMyDailyReports Error]:', error.message);
    return fail(res, 500, 'Failed to load your reports');
  }
};

/** GET /api/daily-reports  (Master Admin / managers) */
export const listDailyReports = async (req, res) => {
  try {
    if (!seesAllDailyReports(req.access)) return fail(res, 403, 'Only Master Admin can see everyone\'s reports');
    const today = istToday();
    const to = isDateKey(req.query.to) ? req.query.to : today;
    const from = isDateKey(req.query.from) ? req.query.from : to;
    if (from > to) return fail(res, 400, 'The start date must be before the end date');
    const spanDays = (new Date(`${to}T00:00:00Z`) - new Date(`${from}T00:00:00Z`)) / 86400000 + 1;
    if (spanDays > MAX_DAYS) return fail(res, 400, `Choose at most ${MAX_DAYS} days`);

    const branch = branchFilter(req.access);
    const filter = { ...branch, day: { $gte: from, $lte: to } };
    if (req.query.by && mongoose.isValidObjectId(req.query.by)) filter.adminId = req.query.by;
    if (req.query.role) filter.roleName = String(req.query.role).slice(0, 60);
    const rx = searchRegex(req.query.q);
    if (rx) filter.$or = [{ name: rx }, { workDone: rx }, { issues: rx }, { tomorrowPlan: rx }];

    const rows = await DailyReport.find(filter).sort({ day: -1, submittedAt: -1 }).limit(1000).lean();

    // Staff in reach, to show who has NOT sent a report (only for a single day)
    let staff = [];
    let missing = [];
    const staffFilter = { isActive: { $ne: false }, ...branch };
    const admins = await Admin.find(staffFilter).select('name email role roleId branchCode').sort({ name: 1 }).lean();
    const roles = await Role.find({ _id: { $in: admins.map((a) => a.roleId).filter(Boolean) } }).select('name').lean();
    const roleName = new Map(roles.map((r) => [String(r._id), r.name]));
    staff = admins
      .filter((a) => String(a._id) !== String(req.admin._id) && a.role !== 'Master Admin')
      .map((a) => ({ id: a._id, name: a.name, email: a.email, roleName: a.roleId ? roleName.get(String(a.roleId)) || '' : (a.role || ''), branchCode: a.branchCode || '' }));
    if (from === to) {
      const sent = new Set(rows.map((r) => String(r.adminId)));
      missing = staff.filter((s) => !sent.has(String(s.id)));
    }

    return res.json({
      success: true,
      from, to,
      roles: [...new Set([...staff.map((s) => s.roleName), ...rows.map((r) => r.roleName)].filter(Boolean))].sort(),
      staff,
      missing,
      unseen: rows.filter((r) => !r.seenAt).length,
      data: rows.map(publicReport)
    });
  } catch (error) {
    console.error('[listDailyReports Error]:', error.message);
    return fail(res, 500, 'Failed to load reports');
  }
};

/** PUT /api/daily-reports/:id/seen */
export const markDailyReportSeen = async (req, res) => {
  try {
    if (!seesAllDailyReports(req.access)) return fail(res, 403, 'Only Master Admin can mark reports as read');
    if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 404, 'Report not found');
    const report = await DailyReport.findOne({ _id: req.params.id, ...branchFilter(req.access) });
    if (!report) return fail(res, 404, 'Report not found');
    if (!report.seenAt) {
      report.seenAt = new Date();
      report.seenByName = req.admin?.name || 'Admin';
      await report.save();
    }
    return res.json({ success: true, data: publicReport(report) });
  } catch (error) {
    console.error('[markDailyReportSeen Error]:', error.message);
    return fail(res, 500, 'Failed to update the report');
  }
};
