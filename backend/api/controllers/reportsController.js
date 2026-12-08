/**
 * ============================================================================
 * CONTROLLER: ANALYTICS & REPORTS (reportsController.js)
 * ============================================================================
 * GET /api/admin/analytics/overview?months=12
 *   Month-wise numbers for the analytics screens. Each block is sent only with
 *   that module's view right and only for the caller's branch.
 * GET /api/admin/reports            → reports this caller may download
 * GET /api/admin/reports/:key?from=&to=
 *   One report as { title, columns, rows } for preview and CSV download.
 * All numbers come from the portal records (Payment, Admission, Lead, Student,
 * Attendance, Batch, Expense, Certificate, PlacementRecord). No sample data.
 */

import { Admission, Payment, Attendance, Batch, Expense, Certificate, PlacementRecord } from '../../models/Academic.js';
import { Student, STUDENT_STATUSES } from '../../models/Student.js';
import { Lead } from '../../models/Lead.js';
import { can } from '../../services/accessService.js';
import { istToday, scope, fail } from '../../services/opsHelpers.js';
import { isTeacherScoped } from '../../services/teacherScope.js';
import { loadDues } from './financeController.js';
import { percentFrom } from './attendanceController.js';

const MAX_ROWS = 5000;
const IST = '+05:30';
const istStart = (key) => new Date(`${key}T00:00:00.000${IST}`);
const monthKey = (d) => d.slice(0, 7);
const addMonths = (ym, n) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
const monthsList = (fromYm, count) => Array.from({ length: count }, (_, i) => addMonths(fromYm, i));
const ymExpr = (field) => ({ $dateToString: { format: '%Y-%m', date: field, timezone: IST } });
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : '');
const isoDay = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? s : null);

/** Period from ?from=YYYY-MM-DD&to=YYYY-MM-DD (IST), default: last 12 months */
const periodOf = (req) => {
  const today = istToday();
  const to = isoDay(req.query.to) || today;
  const from = isoDay(req.query.from) || `${addMonths(monthKey(today), -11)}-01`;
  const end = new Date(istStart(to).getTime() + 24 * 3600 * 1000);
  return { from, to, range: { $gte: istStart(from), $lt: end } };
};

const toMap = (rows) => new Map(rows.map((r) => [r._id, r]));

// ---------------------------------------------------------------------------
// OVERVIEW (analytics screens)
// ---------------------------------------------------------------------------
const revenueBlock = async (req, months, range) => {
  const base = { ...scope(req), status: 'valid', paidOn: range };
  const [byMonth, byMode, byCourse, expMonth, expCat, dues] = await Promise.all([
    Payment.aggregate([{ $match: base }, { $group: { _id: ymExpr('$paidOn'), amount: { $sum: '$amount' }, n: { $sum: 1 }, gst: { $sum: { $add: ['$cgst', '$sgst'] } } } }]),
    Payment.aggregate([{ $match: base }, { $group: { _id: '$mode', amount: { $sum: '$amount' }, n: { $sum: 1 } } }, { $sort: { amount: -1 } }]),
    Payment.aggregate([{ $match: base }, { $group: { _id: '$courseName', amount: { $sum: '$amount' }, n: { $sum: 1 } } }, { $sort: { amount: -1 } }, { $limit: 10 }]),
    Expense.aggregate([{ $match: { ...scope(req), paidOn: range } }, { $group: { _id: ymExpr('$paidOn'), amount: { $sum: '$amount' } } }]),
    Expense.aggregate([{ $match: { ...scope(req), paidOn: range } }, { $group: { _id: '$category', amount: { $sum: '$amount' } } }, { $sort: { amount: -1 } }, { $limit: 8 }]),
    loadDues(req)
  ]);
  const pm = toMap(byMonth);
  const em = toMap(expMonth);
  const monthly = months.map((m) => ({
    month: m,
    collected: pm.get(m)?.amount || 0,
    receipts: pm.get(m)?.n || 0,
    gst: Math.round(pm.get(m)?.gst || 0),
    expenses: em.get(m)?.amount || 0
  }));
  const collected = monthly.reduce((s, r) => s + r.collected, 0);
  const expenses = monthly.reduce((s, r) => s + r.expenses, 0);
  const open = dues.filter((d) => d.balance > 0);
  return {
    collected,
    receipts: monthly.reduce((s, r) => s + r.receipts, 0),
    expenses,
    net: collected - expenses,
    outstanding: open.reduce((s, d) => s + d.balance, 0),
    outstandingCount: open.length,
    overdue: dues.reduce((s, d) => s + (d.overdue || 0), 0),
    overdueCount: dues.filter((d) => d.overdue > 0).length,
    monthly,
    byMode: byMode.map((r) => ({ mode: r._id, amount: r.amount, count: r.n })),
    byCourse: byCourse.map((r) => ({ course: r._id || 'Other', amount: r.amount, count: r.n })),
    expenseByCategory: expCat.map((r) => ({ category: r._id || 'Other', amount: r.amount }))
  };
};

const admissionsBlock = async (req, months, range) => {
  const base = { ...scope(req), createdAt: range };
  const [byMonth, byStatus, byCourse, byCounsellor] = await Promise.all([
    Admission.aggregate([{ $match: base }, {
      $group: {
        _id: ymExpr('$createdAt'),
        total: { $sum: 1 },
        approved: { $sum: { $cond: [{ $in: ['$status', ['approved', 'completed']] }, 1, 0] } }
      }
    }]),
    Admission.aggregate([{ $match: base }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Admission.aggregate([
      { $match: { ...base, status: { $in: ['approved', 'completed'] } } },
      { $group: { _id: '$courseName', n: { $sum: 1 }, fee: { $sum: '$feeFinal' }, discount: { $sum: '$discount' } } },
      { $sort: { n: -1 } }, { $limit: 10 }
    ]),
    Admission.aggregate([
      { $match: base },
      {
        $group: {
          _id: { $ifNull: [{ $cond: [{ $eq: ['$counsellorName', ''] }, null, '$counsellorName'] }, 'Not set'] },
          total: { $sum: 1 },
          approved: { $sum: { $cond: [{ $in: ['$status', ['approved', 'completed']] }, 1, 0] } },
          fee: { $sum: { $cond: [{ $in: ['$status', ['approved', 'completed']] }, '$feeFinal', 0] } }
        }
      },
      { $sort: { approved: -1, total: -1 } }, { $limit: 10 }
    ])
  ]);
  const mm = toMap(byMonth);
  const status = { pending: 0, approved: 0, rejected: 0, cancelled: 0, completed: 0 };
  for (const r of byStatus) status[r._id] = r.n;
  return {
    total: byStatus.reduce((s, r) => s + r.n, 0),
    status,
    monthly: months.map((m) => ({ month: m, total: mm.get(m)?.total || 0, approved: mm.get(m)?.approved || 0 })),
    byCourse: byCourse.map((r) => ({ course: r._id || 'Other', count: r.n, fee: r.fee, discount: r.discount })),
    byCounsellor: byCounsellor.map((r) => ({ name: r._id, total: r.total, approved: r.approved, fee: r.fee }))
  };
};

const leadsBlock = async (req, months, range) => {
  const base = { ...scope(req), createdAt: range };
  const [byMonth, byStatus, byCity, byCourse, byOwner] = await Promise.all([
    Lead.aggregate([{ $match: base }, { $group: { _id: ymExpr('$createdAt'), n: { $sum: 1 }, enrolled: { $sum: { $cond: [{ $eq: ['$status', 'Enrolled'] }, 1, 0] } } } }]),
    Lead.aggregate([{ $match: base }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Lead.aggregate([{ $match: base }, { $group: { _id: { $cond: [{ $eq: ['$city', ''] }, 'Unknown', '$city'] }, n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 8 }]),
    Lead.aggregate([{ $match: base }, { $group: { _id: '$course', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 8 }]),
    Lead.aggregate([
      { $match: base },
      { $group: { _id: { $cond: [{ $eq: ['$assignedName', ''] }, 'Not assigned', '$assignedName'] }, n: { $sum: 1 }, enrolled: { $sum: { $cond: [{ $eq: ['$status', 'Enrolled'] }, 1, 0] } }, calls: { $sum: '$callCount' } } },
      { $sort: { n: -1 } }, { $limit: 10 }
    ])
  ]);
  const mm = toMap(byMonth);
  const status = { New: 0, Contacted: 0, 'In Progress': 0, Enrolled: 0 };
  for (const r of byStatus) status[r._id || 'New'] = (status[r._id || 'New'] || 0) + r.n;
  const total = byStatus.reduce((s, r) => s + r.n, 0);
  return {
    total,
    status,
    conversion: total ? Math.round((status.Enrolled / total) * 1000) / 10 : 0,
    monthly: months.map((m) => ({ month: m, leads: mm.get(m)?.n || 0, enrolled: mm.get(m)?.enrolled || 0 })),
    byCity: byCity.map((r) => ({ city: r._id, count: r.n })),
    byCourse: byCourse.map((r) => ({ course: r._id || 'Other', count: r.n })),
    byOwner: byOwner.map((r) => ({ name: r._id, leads: r.n, enrolled: r.enrolled, calls: r.calls }))
  };
};

const studentsBlock = async (req, months, range, today) => {
  const a = req.access;
  const base = scope(req);
  const from30 = new Date(istStart(today).getTime() - 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const [byStatus, byBranch, byMonth, att, certs, placed] = await Promise.all([
    Student.aggregate([{ $match: base }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Student.aggregate([{ $match: base }, { $group: { _id: '$branchCode', n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
    Student.aggregate([{ $match: { ...base, createdAt: range } }, { $group: { _id: ymExpr('$createdAt'), n: { $sum: 1 } } }]),
    can(a, 'attendance', 'view')
      ? Attendance.aggregate([
        { $match: { ...base, auditStatus: 'approved', date: { $gte: from30, $lte: today } } },
        {
          $group: {
            _id: { s: '$studentRef', b: '$batchId' },
            present: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } },
            late: { $sum: { $cond: [{ $eq: ['$status', 'late'] }, 1, 0] } },
            absent: { $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] } }
          }
        }
      ])
      : null,
    can(a, 'certificates', 'view') ? Certificate.countDocuments({ ...base, status: 'issued', issueDate: range }) : null,
    can(a, 'placements', 'view')
      ? PlacementRecord.aggregate([{ $match: { ...base, createdAt: range } }, { $group: { _id: { k: '$kind', s: '$status' }, n: { $sum: 1 }, pkg: { $max: '$packageLpa' } } }])
      : null
  ]);
  const statuses = Object.fromEntries(STUDENT_STATUSES.map((s) => [s, 0]));
  for (const r of byStatus) statuses[r._id || 'registered'] = (statuses[r._id || 'registered'] || 0) + r.n;
  const mm = toMap(byMonth);

  let attendance = null;
  if (att) {
    const sums = att.reduce((s, r) => ({ present: s.present + r.present, late: s.late + r.late, absent: s.absent + r.absent }), { present: 0, late: 0, absent: 0 });
    const per = att.map((r) => ({ counted: r.present + r.late + r.absent, pct: percentFrom(r) })).filter((r) => r.counted >= 3 && r.pct !== null);
    attendance = { rate30: percentFrom(sums), students: per.length, below75: per.filter((r) => r.pct < 75).length };
  }
  let placements = null;
  if (placed) {
    const count = (k, list) => placed.filter((r) => r._id.k === k && list.includes(r._id.s)).reduce((s, r) => s + r.n, 0);
    placements = {
      jobsSelected: count('job', ['selected', 'joined']),
      internships: count('internship', ['selected', 'joined']),
      visits: count('industry_visit', ['visited']),
      bestPackageLpa: placed.filter((r) => r._id.k === 'job').reduce((m, r) => Math.max(m, r.pkg || 0), 0)
    };
  }
  return {
    total: byStatus.reduce((s, r) => s + r.n, 0),
    byStatus: statuses,
    byBranch: byBranch.map((r) => ({ branch: r._id || '—', count: r.n })),
    monthly: months.map((m) => ({ month: m, joined: mm.get(m)?.n || 0 })),
    attendance,
    certificates: certs,
    placements
  };
};

export const getAnalyticsOverview = async (req, res) => {
  try {
    if (isTeacherScoped(req)) return fail(res, 403, 'Teachers use their own home screen');
    const today = istToday();
    const count = Math.min(Math.max(parseInt(req.query.months, 10) || 12, 3), 24);
    const firstMonth = addMonths(monthKey(today), -(count - 1));
    const months = monthsList(firstMonth, count);
    const range = { $gte: istStart(`${firstMonth}-01`), $lt: new Date(istStart(today).getTime() + 24 * 3600 * 1000) };
    const a = req.access;
    const [revenue, admissions, leads, students] = await Promise.all([
      can(a, 'finance', 'view') ? revenueBlock(req, months, range) : null,
      can(a, 'admissions', 'view') ? admissionsBlock(req, months, range) : null,
      can(a, 'leads', 'view') ? leadsBlock(req, months, range) : null,
      can(a, 'students', 'view') ? studentsBlock(req, months, range, today) : null
    ]);
    return res.json({ success: true, data: { months, from: `${firstMonth}-01`, to: today, revenue, admissions, leads, students } });
  } catch (error) {
    console.error('[getAnalyticsOverview Error]:', error.message);
    return fail(res, 500, 'Could not load analytics');
  }
};

// ---------------------------------------------------------------------------
// REPORTS (preview + CSV)
// ---------------------------------------------------------------------------
const REPORTS = {
  leads: {
    title: 'Lead inquiries', module: 'leads', group: 'CRM', desc: 'Every inquiry with course, city, status, counsellor and calls.',
    run: async (req, p) => (await Lead.find({ ...scope(req), createdAt: p.range }).sort({ createdAt: -1 }).limit(MAX_ROWS).lean()).map((l) => ({
      Date: fmtDate(l.createdAt), 'Lead ID': l.leadId || '', Name: l.name, Phone: l.phone, City: l.city || l.location || '',
      Course: l.course, Status: l.status, Counsellor: l.assignedName || '', Calls: l.callCount || 0,
      'Next follow-up': fmtDate(l.followUpAt), Branch: l.branchCode || ''
    }))
  },
  admissions: {
    title: 'Admissions', module: 'admissions', group: 'Admissions', desc: 'Admission forms with fee, discount, counsellor and approval.',
    run: async (req, p) => (await Admission.find({ ...scope(req), createdAt: p.range }).sort({ createdAt: -1 }).limit(MAX_ROWS).lean()).map((a) => ({
      Date: fmtDate(a.createdAt), 'Admission no': a.admissionNo, 'Student ID': a.studentId, Student: a.studentName, Phone: a.phone,
      Course: a.courseName, 'Total fee': a.feeTotal, Discount: a.discount, 'Final fee': a.feeFinal, Free: a.isFree ? 'Yes' : '',
      Installments: (a.installments || []).length, Counsellor: a.counsellorName || '', Status: a.status,
      'Approved on': fmtDate(a.approvedAt), 'Approved by': a.approvedByName || '', Branch: a.branchCode
    }))
  },
  payments: {
    title: 'Fee collection (receipts)', module: 'finance', group: 'Finance', desc: 'Every receipt with mode, reference and GST split.',
    run: async (req, p) => (await Payment.find({ ...scope(req), paidOn: p.range }).sort({ paidOn: -1 }).limit(MAX_ROWS).lean()).map((r) => ({
      Date: fmtDate(r.paidOn), 'Receipt no': r.receiptNo, 'Student ID': r.studentId, Student: r.studentName, Course: r.courseName,
      Amount: r.amount, Mode: r.mode, Reference: r.reference || '', 'GST %': r.gstRate || 0, Taxable: r.taxableAmount || 0,
      CGST: r.cgst || 0, SGST: r.sgst || 0, Status: r.status, 'Collected by': r.collectedByName || '', Branch: r.branchCode
    }))
  },
  dues: {
    title: 'Pending & overdue fees', module: 'finance', group: 'Finance', desc: 'Students with a balance today, with the overdue part.', noPeriod: true,
    run: async (req) => (await loadDues(req)).filter((d) => d.balance > 0).sort((a, b) => (b.overdue - a.overdue) || (b.balance - a.balance)).map((d) => ({
      'Student ID': d.studentId, Student: d.studentName, Phone: d.phone, Course: d.courseName, 'Final fee': d.fee,
      Paid: d.paid, Balance: d.balance, Overdue: d.overdue || 0, 'Next due': fmtDate(d.nextDueDate), 'Next amount': d.nextDueAmount || 0,
      'Last paid': fmtDate(d.lastPaidOn), Branch: d.branchCode
    }))
  },
  expenses: {
    title: 'Expenses', module: 'finance', group: 'Finance', desc: 'Branch expenses by category, including salary payments.',
    run: async (req, p) => (await Expense.find({ ...scope(req), paidOn: p.range }).sort({ paidOn: -1 }).limit(MAX_ROWS).lean()).map((e) => ({
      Date: fmtDate(e.paidOn), Category: e.category, Amount: e.amount, Mode: e.mode, Note: e.note || '', 'Added by': e.addedByName || '', Branch: e.branchCode
    }))
  },
  monthly: {
    title: 'Month-wise business summary', module: 'finance', group: 'Growth', desc: 'Collection, expenses, admissions and leads per month.',
    run: async (req, p) => {
      const months = [];
      for (let m = monthKey(p.from); m <= monthKey(p.to) && months.length < 36; m = addMonths(m, 1)) months.push(m);
      const [pay, exp, adm, lead] = await Promise.all([
        Payment.aggregate([{ $match: { ...scope(req), status: 'valid', paidOn: p.range } }, { $group: { _id: ymExpr('$paidOn'), a: { $sum: '$amount' }, n: { $sum: 1 } } }]),
        Expense.aggregate([{ $match: { ...scope(req), paidOn: p.range } }, { $group: { _id: ymExpr('$paidOn'), a: { $sum: '$amount' } } }]),
        can(req.access, 'admissions', 'view') ? Admission.aggregate([{ $match: { ...scope(req), createdAt: p.range, status: { $in: ['approved', 'completed'] } } }, { $group: { _id: ymExpr('$createdAt'), n: { $sum: 1 } } }]) : [],
        can(req.access, 'leads', 'view') ? Lead.aggregate([{ $match: { ...scope(req), createdAt: p.range } }, { $group: { _id: ymExpr('$createdAt'), n: { $sum: 1 } } }]) : []
      ]);
      const [pm, em, am, lm] = [toMap(pay), toMap(exp), toMap(adm), toMap(lead)];
      return months.map((m) => ({
        Month: m, Collected: pm.get(m)?.a || 0, Receipts: pm.get(m)?.n || 0, Expenses: em.get(m)?.a || 0,
        Net: (pm.get(m)?.a || 0) - (em.get(m)?.a || 0), Admissions: am.get(m)?.n || 0, Leads: lm.get(m)?.n || 0
      }));
    }
  },
  courses: {
    title: 'Course-wise admissions & collection', module: 'admissions', group: 'Courses', desc: 'Admissions, fee booked and fee collected per course.',
    run: async (req, p) => {
      const [adm, pay] = await Promise.all([
        Admission.aggregate([
          { $match: { ...scope(req), createdAt: p.range, status: { $in: ['approved', 'completed'] } } },
          { $group: { _id: '$courseName', n: { $sum: 1 }, fee: { $sum: '$feeFinal' }, disc: { $sum: '$discount' }, done: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } } } }
        ]),
        can(req.access, 'finance', 'view')
          ? Payment.aggregate([{ $match: { ...scope(req), status: 'valid', paidOn: p.range } }, { $group: { _id: '$courseName', a: { $sum: '$amount' } } }])
          : []
      ]);
      const pm = toMap(pay);
      const names = [...new Set([...adm.map((r) => r._id), ...pay.map((r) => r._id)])];
      const am = toMap(adm);
      return names.map((n) => ({
        Course: n || 'Other', Admissions: am.get(n)?.n || 0, Completed: am.get(n)?.done || 0, 'Fee booked': am.get(n)?.fee || 0,
        Discount: am.get(n)?.disc || 0, ...(can(req.access, 'finance', 'view') ? { Collected: pm.get(n)?.a || 0 } : {})
      })).sort((a, b) => b.Admissions - a.Admissions);
    }
  },
  counsellors: {
    title: 'Counsellor performance', module: 'leads', group: 'Sales', desc: 'Leads, calls and enrolments per counsellor.',
    run: async (req, p) => {
      const rows = await Lead.aggregate([
        { $match: { ...scope(req), createdAt: p.range } },
        {
          $group: {
            _id: { $cond: [{ $eq: ['$assignedName', ''] }, 'Not assigned', '$assignedName'] },
            leads: { $sum: 1 }, calls: { $sum: '$callCount' },
            contacted: { $sum: { $cond: [{ $ne: ['$status', 'New'] }, 1, 0] } },
            enrolled: { $sum: { $cond: [{ $eq: ['$status', 'Enrolled'] }, 1, 0] } }
          }
        },
        { $sort: { enrolled: -1, leads: -1 } }
      ]);
      return rows.map((r) => ({
        Counsellor: r._id, Leads: r.leads, Contacted: r.contacted, Calls: r.calls, Enrolled: r.enrolled,
        'Conversion %': r.leads ? Math.round((r.enrolled / r.leads) * 1000) / 10 : 0
      }));
    }
  },
  attendance: {
    title: 'Student attendance', module: 'attendance', group: 'Academic', desc: 'Present / late / absent per student and batch (checked records), with %.',
    run: async (req, p) => {
      const rows = await Attendance.aggregate([
        { $match: { ...scope(req), auditStatus: 'approved', date: { $gte: p.from, $lte: p.to } } },
        {
          $group: {
            _id: { s: '$studentRef', b: '$batchId' },
            name: { $first: '$studentName' }, studentId: { $first: '$studentId' },
            present: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } },
            late: { $sum: { $cond: [{ $eq: ['$status', 'late'] }, 1, 0] } },
            absent: { $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] } },
            leave: { $sum: { $cond: [{ $eq: ['$status', 'leave'] }, 1, 0] } }
          }
        },
        { $limit: MAX_ROWS }
      ]);
      const batches = new Map((await Batch.find({ _id: { $in: rows.map((r) => r._id.b) } }).select('code name').lean()).map((b) => [String(b._id), b]));
      return rows.map((r) => {
        const pct = percentFrom(r);
        return {
          'Student ID': r.studentId || '', Student: r.name || '', Batch: batches.get(String(r._id.b))?.name || '', 'Batch code': batches.get(String(r._id.b))?.code || '',
          Present: r.present, Late: r.late, Absent: r.absent, Leave: r.leave, 'Attendance %': pct ?? '', 'Below 75%': pct !== null && pct < 75 ? 'Yes' : ''
        };
      }).sort((a, b) => (Number(a['Attendance %']) || 0) - (Number(b['Attendance %']) || 0));
    }
  },
  batches: {
    title: 'Batch occupancy & schedule', module: 'batches', group: 'Batches', desc: 'Every batch with timing, teacher, seats filled and dates.', noPeriod: true,
    run: async (req) => (await Batch.find(scope(req)).sort({ status: 1, startDate: -1 }).limit(MAX_ROWS).lean()).map((b) => ({
      Code: b.code, Batch: b.name, Course: b.courseName, Teacher: b.teacherName || '', Days: (b.days || []).join(' '),
      Time: `${b.startTime}-${b.endTime}`, Students: (b.students || []).length, Capacity: b.capacity,
      'Fill %': b.capacity ? Math.round(((b.students || []).length / b.capacity) * 100) : '', Status: b.status,
      Start: fmtDate(b.startDate), End: fmtDate(b.endDate), Branch: b.branchCode
    }))
  },
  certificates: {
    title: 'Certificates issued', module: 'certificates', group: 'Academic', desc: 'Certificate numbers with grade and attendance.',
    run: async (req, p) => (await Certificate.find({ ...scope(req), issueDate: p.range }).sort({ issueDate: -1 }).limit(MAX_ROWS).lean()).map((c) => ({
      'Issued on': fmtDate(c.issueDate), 'Certificate no': c.certNo, 'Student ID': c.studentId, Student: c.studentName, Course: c.courseName,
      Batch: c.batchCode || '', Grade: c.grade || '', 'Attendance %': c.attendancePct || '', Status: c.status, 'Issued by': c.issuedByName || ''
    }))
  },
  placements: {
    title: 'Placements & internships', module: 'placements', group: 'Placement', desc: 'Jobs, internships and industry visits with company and package.',
    run: async (req, p) => (await PlacementRecord.find({ ...scope(req), createdAt: p.range }).sort({ createdAt: -1 }).limit(MAX_ROWS).lean()).map((r) => ({
      Date: fmtDate(r.eventDate || r.createdAt), Type: r.kind, 'Student ID': r.studentId || '', Student: r.studentName || '', Company: r.company,
      Role: r.role || '', 'Package (LPA)': r.packageLpa || '', Status: r.status, Branch: r.branchCode
    }))
  }
};

export const listReports = (req, res) => {
  if (isTeacherScoped(req)) return res.json({ success: true, data: [] });
  const data = Object.entries(REPORTS)
    .filter(([, r]) => can(req.access, r.module, 'view'))
    .map(([key, r]) => ({ key, title: r.title, desc: r.desc, group: r.group, noPeriod: Boolean(r.noPeriod) }));
  return res.json({ success: true, data });
};

export const getReport = async (req, res) => {
  try {
    const r = REPORTS[req.params.key];
    if (!r) return fail(res, 404, 'Unknown report');
    if (isTeacherScoped(req) || !can(req.access, r.module, 'view')) return fail(res, 403, 'You do not have access to this report');
    const p = periodOf(req);
    if (p.from > p.to) return fail(res, 400, '"From" date is after "to" date');
    const rows = await r.run(req, p);
    const columns = rows.length ? Object.keys(rows[0]) : [];
    return res.json({
      success: true,
      data: { key: req.params.key, title: r.title, from: r.noPeriod ? null : p.from, to: r.noPeriod ? null : p.to, columns, rows, truncated: rows.length >= MAX_ROWS }
    });
  } catch (error) {
    console.error('[getReport Error]:', error.message);
    return fail(res, 500, 'Could not build the report');
  }
};
