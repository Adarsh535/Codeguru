/**
 * ============================================================================
 * CONTROLLER: OWNER / STAFF DASHBOARD SUMMARY (dashboardController.js)
 * ============================================================================
 * GET /api/admin/dashboard/summary
 * Real numbers from the portal models (Payment, Admission, Student, Attendance,
 * Lead). Every block is limited to the caller's branch, and a block is only
 * sent when the caller may view that module (money only with finance:view).
 * Teachers get their own home screen instead (403 here).
 */

import mongoose from 'mongoose';
import { Admission, Payment, Attendance, Batch } from '../../models/Academic.js';
import { Student, STUDENT_STATUSES } from '../../models/Student.js';
import { Lead } from '../../models/Lead.js';
import { StudentPhoto } from '../../models/StudentPhoto.js';
import { can } from '../../services/accessService.js';
import { istToday, scope, fail } from '../../services/opsHelpers.js';
import { isTeacherScoped } from '../../services/teacherScope.js';
import { loadDues } from './financeController.js';
import { percentFrom } from './attendanceController.js';

const DAY_MS = 24 * 3600 * 1000;
const istStart = (key) => new Date(`${key}T00:00:00.000+05:30`);
const shiftDays = (key, days) => {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LOW_ATTENDANCE = 75;

const money = async (req, today) => {
  const base = { ...scope(req), status: 'valid' };
  const monthStart = `${today.slice(0, 7)}-01`;
  const todayRange = { $gte: istStart(today), $lt: new Date(istStart(today).getTime() + DAY_MS) };
  const monthRange = { $gte: istStart(monthStart), $lt: new Date(istStart(today).getTime() + DAY_MS) };
  const weekFrom = shiftDays(today, -6);

  const [todayC, monthC, byCourse, byDay, dues] = await Promise.all([
    Payment.aggregate([{ $match: { ...base, paidOn: todayRange } }, { $group: { _id: null, a: { $sum: '$amount' }, n: { $sum: 1 } } }]),
    Payment.aggregate([{ $match: { ...base, paidOn: monthRange } }, { $group: { _id: null, a: { $sum: '$amount' }, n: { $sum: 1 } } }]),
    Payment.aggregate([
      { $match: { ...base, paidOn: monthRange } },
      { $group: { _id: '$courseName', amount: { $sum: '$amount' }, count: { $sum: 1 } } },
      { $sort: { amount: -1 } },
      { $limit: 8 }
    ]),
    Payment.aggregate([
      { $match: { ...base, paidOn: { $gte: istStart(weekFrom), $lt: todayRange.$lt } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$paidOn', timezone: '+05:30' } }, amount: { $sum: '$amount' } } }
    ]),
    loadDues(req)
  ]);

  const dayMap = new Map(byDay.map((r) => [r._id, r.amount]));
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const date = shiftDays(weekFrom, i);
    return { date, amount: dayMap.get(date) || 0 };
  });
  const open = dues.filter((d) => d.balance > 0);
  const overdue = dues.filter((d) => d.overdue > 0);
  return {
    todayCollected: todayC[0]?.a || 0,
    todayReceipts: todayC[0]?.n || 0,
    monthCollected: monthC[0]?.a || 0,
    monthReceipts: monthC[0]?.n || 0,
    outstanding: open.reduce((s, d) => s + d.balance, 0),
    outstandingCount: open.length,
    overdue: overdue.reduce((s, d) => s + d.overdue, 0),
    overdueCount: overdue.length,
    byCourse: byCourse.map((r) => ({ course: r._id || 'Other', amount: r.amount, count: r.count })),
    last7
  };
};

const admissions = async (req, today) => {
  const base = scope(req);
  const monthStart = `${today.slice(0, 7)}-01`;
  const [todayN, monthN, pending] = await Promise.all([
    Admission.countDocuments({ ...base, createdAt: { $gte: istStart(today) }, status: { $nin: ['rejected', 'cancelled'] } }),
    Admission.countDocuments({ ...base, createdAt: { $gte: istStart(monthStart) }, status: { $nin: ['rejected', 'cancelled'] } }),
    Admission.countDocuments({ ...base, status: 'pending' })
  ]);
  return { today: todayN, month: monthN, pendingApproval: pending };
};

const students = async (req) => {
  const rows = await Student.aggregate([{ $match: scope(req) }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
  const byStatus = Object.fromEntries(STUDENT_STATUSES.map((s) => [s, 0]));
  for (const r of rows) byStatus[r._id || 'registered'] = (byStatus[r._id || 'registered'] || 0) + r.n;
  return { total: rows.reduce((s, r) => s + r.n, 0), byStatus };
};

const attendance = async (req, today) => {
  const base = scope(req);
  const weekday = WEEKDAYS[new Date(`${today}T12:00:00Z`).getUTCDay()];
  const batches = await Batch.find({ ...base, status: 'running', days: weekday }).select('_id students').lean();
  const expected = batches.reduce((s, b) => s + (b.students?.length || 0), 0);

  const [todayRows, pendingAudit, low] = await Promise.all([
    Attendance.aggregate([
      { $match: { ...base, date: today, auditStatus: { $ne: 'rejected' } } },
      { $group: { _id: '$status', n: { $sum: 1 } } }
    ]),
    Attendance.countDocuments({ ...base, auditStatus: { $in: ['pending', 'query'] } }),
    Attendance.aggregate([
      { $match: { ...base, auditStatus: 'approved', date: { $gte: shiftDays(today, -30), $lte: today } } },
      {
        $group: {
          _id: { s: '$studentRef', b: '$batchId' },
          name: { $first: '$studentName' },
          studentId: { $first: '$studentId' },
          present: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } },
          late: { $sum: { $cond: [{ $eq: ['$status', 'late'] }, 1, 0] } },
          absent: { $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] } }
        }
      }
    ])
  ]);

  const counts = { present: 0, late: 0, absent: 0, leave: 0 };
  for (const r of todayRows) if (r._id in counts) counts[r._id] = r.n;
  const marked = counts.present + counts.late + counts.absent + counts.leave;

  const lowRows = low
    .map((r) => ({ ...r, counted: r.present + r.late + r.absent, percent: percentFrom(r) }))
    .filter((r) => r.counted >= 3 && r.percent !== null && r.percent < LOW_ATTENDANCE)
    .sort((a, b) => a.percent - b.percent)
    .slice(0, 8);
  const batchIds = [...new Set(lowRows.map((r) => String(r._id.b)))].map((id) => new mongoose.Types.ObjectId(id));
  const names = new Map((await Batch.find({ _id: { $in: batchIds } }).select('name code').lean()).map((b) => [String(b._id), b]));

  return {
    date: today,
    batchesToday: batches.length,
    expected,
    marked,
    ...counts,
    notMarked: Math.max(expected - marked, 0),
    rate: percentFrom(counts),
    pendingAudit,
    low: lowRows.map((r) => ({
      studentRef: r._id.s,
      studentId: r.studentId || '',
      name: r.name || 'Student',
      batch: names.get(String(r._id.b))?.name || '',
      percent: r.percent,
      absent: r.absent,
      counted: r.counted
    }))
  };
};

const leads = async (req, today) => {
  const base = scope(req);
  const [rows, todayN] = await Promise.all([
    Lead.aggregate([{ $match: base }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Lead.countDocuments({ ...base, createdAt: { $gte: istStart(today) } })
  ]);
  const byStatus = { New: 0, Contacted: 0, 'In Progress': 0, Enrolled: 0 };
  for (const r of rows) byStatus[r._id || 'New'] = (byStatus[r._id || 'New'] || 0) + r.n;
  const total = rows.reduce((s, r) => s + r.n, 0);
  return { total, today: todayN, byStatus, conversion: total ? Math.round((byStatus.Enrolled / total) * 1000) / 10 : 0 };
};

// ---------------------------------------------------------------------------
// Extra blocks for the glass dashboard: 7-day trends, this week's schedule,
// and the newest students (for the avatar ring). Same branch scope as above.
// ---------------------------------------------------------------------------
const changePct = (now, before) => {
  if (!before) return now ? 100 : 0;
  return Math.round(((now - before) / before) * 1000) / 10;
};

const dailyCounts = async (Model, match, today, field = 'createdAt') => {
  const from = shiftDays(today, -13);
  const rows = await Model.aggregate([
    { $match: { ...match, [field]: { $gte: istStart(from), $lt: new Date(istStart(today).getTime() + DAY_MS) } } },
    { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: `$${field}`, timezone: '+05:30' } }, n: { $sum: 1 } } }
  ]);
  const map = new Map(rows.map((r) => [r._id, r.n]));
  const days = Array.from({ length: 14 }, (_, i) => map.get(shiftDays(from, i)) || 0);
  const last7 = days.slice(7);
  const prev7 = days.slice(0, 7);
  const sum = (a) => a.reduce((s, n) => s + n, 0);
  return { series: last7, week: sum(last7), change: changePct(sum(last7), sum(prev7)) };
};

const trends = async (req, today, a) => {
  const base = scope(req);
  const out = {};
  const jobs = [];
  if (can(a, 'students', 'view')) jobs.push(dailyCounts(Student, base, today).then((r) => { out.students = r; }));
  if (can(a, 'leads', 'view')) jobs.push(dailyCounts(Lead, base, today).then((r) => { out.leads = r; }));
  if (can(a, 'finance', 'view')) {
    // collection so far this month vs the same days of last month
    const monthStart = `${today.slice(0, 7)}-01`;
    const day = Number(today.slice(8, 10));
    const pm = new Date(`${monthStart}T00:00:00Z`);
    pm.setUTCMonth(pm.getUTCMonth() - 1);
    const prevStart = pm.toISOString().slice(0, 10);
    const prevDays = new Date(Date.UTC(pm.getUTCFullYear(), pm.getUTCMonth() + 1, 0)).getUTCDate();
    const prevEnd = shiftDays(prevStart, Math.min(day, prevDays));
    jobs.push(Payment.aggregate([
      { $match: { ...base, status: 'valid', paidOn: { $gte: istStart(prevStart), $lt: istStart(prevEnd) } } },
      { $group: { _id: null, a: { $sum: '$amount' } } }
    ]).then((r) => { out.prevMonthToDate = r[0]?.a || 0; }));
  }
  if (can(a, 'attendance', 'view')) {
    const from = shiftDays(today, -13);
    jobs.push(Attendance.aggregate([
      { $match: { ...base, date: { $gte: from, $lte: today }, auditStatus: { $ne: 'rejected' } } },
      { $group: { _id: { d: '$date', s: '$status' }, n: { $sum: 1 } } }
    ]).then((rows) => {
      const per = new Map();
      for (const r of rows) {
        const c = per.get(r._id.d) || {};
        c[r._id.s] = r.n;
        per.set(r._id.d, c);
      }
      const rates = Array.from({ length: 14 }, (_, i) => percentFrom(per.get(shiftDays(from, i)) || {}));
      const avg = (arr) => { const v = arr.filter((x) => x !== null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
      const now = avg(rates.slice(7));
      const before = avg(rates.slice(0, 7));
      out.attendance = {
        series: rates.slice(7).map((x) => (x === null ? 0 : x)),
        change: now === null || before === null ? 0 : Math.round((now - before) * 10) / 10
      };
    }));
  }
  await Promise.all(jobs);
  return out;
};

const schedule = async (req, today) => {
  const base = scope(req);
  const todayDate = new Date(`${today}T12:00:00Z`);
  const mondayOffset = (todayDate.getUTCDay() + 6) % 7;
  const monday = shiftDays(today, -mondayOffset);
  const batches = await Batch.find({ ...base, status: 'running' })
    .select('name code courseName days startTime endTime teacherName students').lean();
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = shiftDays(monday, i);
    const day = WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
    return { date, day, count: batches.filter((b) => (b.days || []).includes(day)).length };
  });
  const weekday = WEEKDAYS[todayDate.getUTCDay()];
  const todays = batches.filter((b) => (b.days || []).includes(weekday));
  const markedIds = new Set((await Attendance.distinct('batchId', { ...base, date: today, batchId: { $in: todays.map((b) => b._id) } })).map(String));
  const row = (b) => ({
    _id: b._id,
    name: b.name,
    code: b.code,
    courseName: b.courseName,
    days: b.days || [],
    startTime: b.startTime || '',
    endTime: b.endTime || '',
    teacherName: b.teacherName || '',
    students: b.students?.length || 0,
    marked: markedIds.has(String(b._id))
  });
  const byTime = (x, y) => String(x.startTime).localeCompare(String(y.startTime));
  return {
    week,
    total: todays.length,
    today: todays.sort(byTime).slice(0, 6).map(row),
    // every running batch with its days, so the week strip can show any day
    batches: batches.sort(byTime).slice(0, 60).map(row)
  };
};

const recentStudents = async (req) => {
  const rows = await Student.find(scope(req)).sort({ createdAt: -1 }).limit(6).select('name studentId').lean();
  const withPhoto = new Set((await StudentPhoto.find({ studentRef: { $in: rows.map((r) => r._id) } }).select('studentRef').lean()).map((p) => String(p.studentRef)));
  return rows.map((r) => ({ _id: r._id, name: r.name || 'Student', studentId: r.studentId || '', hasPhoto: withPhoto.has(String(r._id)) }));
};

export const getDashboardSummary = async (req, res) => {
  try {
    if (isTeacherScoped(req)) return fail(res, 403, 'Teachers use their own home screen');
    const today = istToday();
    const a = req.access;
    const [m, ad, st, at, ld, tr, sc, rs] = await Promise.all([
      can(a, 'finance', 'view') ? money(req, today) : null,
      can(a, 'admissions', 'view') ? admissions(req, today) : null,
      can(a, 'students', 'view') ? students(req) : null,
      can(a, 'attendance', 'view') ? attendance(req, today) : null,
      can(a, 'leads', 'view') ? leads(req, today) : null,
      trends(req, today, a),
      can(a, 'batches', 'view') || can(a, 'attendance', 'view') ? schedule(req, today) : null,
      can(a, 'students', 'view') ? recentStudents(req) : null
    ]);
    return res.json({
      success: true,
      data: { today, money: m, admissions: ad, students: st, attendance: at, leads: ld, trends: tr, schedule: sc, recentStudents: rs, serverTime: new Date().toISOString() }
    });
  } catch (error) {
    console.error('[dashboardController getDashboardSummary Error]:', error.message);
    return fail(res, 500, 'Failed to load the dashboard');
  }
};
