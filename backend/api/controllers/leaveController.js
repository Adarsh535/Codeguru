/**
 * ============================================================================
 * CONTROLLER: STUDENT LEAVE (leaveController.js)
 * ============================================================================
 * Student (portal):
 *   GET  /api/attendance/me/leaves              my requests
 *   POST /api/attendance/me/leaves              { from, to, type, reason, batchId? }
 *   POST /api/attendance/me/leaves/:id/cancel   while still pending
 * Staff (attendance rights; teachers only for their own batches):
 *   GET  /api/attendance/leaves?status=pending
 *   POST /api/attendance/leaves/:id/decide      { decision: approved|rejected, note }
 * Approving writes "leave" into attendance for class days up to today (never over
 * a present / late mark). Later days show as leave on that day's attendance sheet.
 */
import mongoose from 'mongoose';
import { Attendance, Batch } from '../../models/Academic.js';
import { LeaveRequest, LEAVE_TYPES } from '../../models/LeaveRequest.js';
import { recordAuditLog } from '../../services/auditService.js';
import { broadcastRealtimeEvent } from '../../services/realtimeService.js';
import { cleanText } from '../../utils/sanitizeInput.js';
import { isId, fail, istToday, scope, canSeeBranch, staffName } from '../../services/opsHelpers.js';
import { isTeacherScoped, teacherBatchIds } from '../../services/teacherScope.js';
import { registerLeaveGroup } from './notificationsController.js';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MAX_SPAN = 15;        // days in one request
const BACK_DAYS = 7;        // may ask for leave already taken in the last week
const AHEAD_DAYS = 60;
const MAX_PENDING = 3;

const isRealDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime()) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const shift = (key, n) => { const d = new Date(`${key}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dateRange = (from, to) => { const out = []; for (let d = from; d <= to; d = shift(d, 1)) out.push(d); return out; };
const weekday = (key) => WEEKDAYS[new Date(`${key}T00:00:00Z`).getUTCDay()];
const classDays = (from, to, batches) => {
  const days = new Set(batches.flatMap((b) => (b.days?.length ? b.days : WEEKDAYS.slice(1, 6))));
  return dateRange(from, to).filter((d) => days.has(weekday(d)));
};

const view = (l) => ({
  id: l._id, studentRef: l.studentRef, studentId: l.studentId, studentName: l.studentName, branchCode: l.branchCode,
  batchId: l.batchId, batchCodes: l.batchCodes, fromDate: l.fromDate, toDate: l.toDate, days: l.days, type: l.type,
  reason: l.reason, status: l.status, decisionNote: l.decisionNote, decidedByName: l.decidedByName, decidedAt: l.decidedAt,
  markedDays: l.markedDays, createdAt: l.createdAt
});

// ---------------------------------------------------------------------------
// STUDENT
// ---------------------------------------------------------------------------
export const listMyLeaves = async (req, res) => {
  try {
    const rows = await LeaveRequest.find({ studentRef: req.student._id }).sort({ createdAt: -1 }).limit(50).lean();
    const batches = await Batch.find({ students: req.student._id, status: { $in: ['running', 'upcoming'] } }).select('code name').lean();
    return res.json({
      success: true,
      data: rows.map(view),
      batches: batches.map((b) => ({ id: b._id, code: b.code, name: b.name })),
      types: LEAVE_TYPES,
      limits: { maxSpan: MAX_SPAN, backDays: BACK_DAYS, aheadDays: AHEAD_DAYS },
      today: istToday()
    });
  } catch (error) {
    console.error('[listMyLeaves Error]:', error.message);
    return fail(res, 500, 'Could not load your leave requests');
  }
};

export const applyLeave = async (req, res) => {
  try {
    const me = req.student;
    const b = req.body || {};
    const from = String(b.from || '');
    const to = String(b.to || b.from || '');
    const today = istToday();
    if (!isRealDate(from) || !isRealDate(to)) return fail(res, 400, 'Pick the leave dates');
    if (from > to) return fail(res, 400, '"From" date must be before "To" date');
    if (from < shift(today, -BACK_DAYS)) return fail(res, 400, `Leave can be asked for at most ${BACK_DAYS} days back`);
    if (to > shift(today, AHEAD_DAYS)) return fail(res, 400, `Leave can be asked for at most ${AHEAD_DAYS} days ahead`);
    if (dateRange(from, to).length > MAX_SPAN) return fail(res, 400, `One request can cover at most ${MAX_SPAN} days`);
    const reason = cleanText(String(b.reason || '')).trim().slice(0, 500);
    if (reason.length < 5) return fail(res, 400, 'Write the reason (at least 5 characters)');
    const type = LEAVE_TYPES.includes(b.type) ? b.type : 'other';

    let batches = await Batch.find({ students: me._id, status: { $in: ['running', 'upcoming'] } }).select('code days branchCode').lean();
    if (!batches.length) return fail(res, 400, 'You are not in a running batch yet');
    if (b.batchId) {
      batches = batches.filter((x) => String(x._id) === String(b.batchId));
      if (!batches.length) return fail(res, 400, 'Pick one of your batches');
    }
    const days = classDays(from, to, batches).length;
    if (!days) return fail(res, 400, 'There is no class on these days');

    const pending = await LeaveRequest.countDocuments({ studentRef: me._id, status: 'pending' });
    if (pending >= MAX_PENDING) return fail(res, 429, `You already have ${pending} requests waiting. Wait for a reply first.`);
    const overlap = await LeaveRequest.exists({ studentRef: me._id, status: { $in: ['pending', 'approved'] }, fromDate: { $lte: to }, toDate: { $gte: from } });
    if (overlap) return fail(res, 409, 'You already asked for leave on some of these days');

    const doc = await LeaveRequest.create({
      studentRef: me._id, studentId: me.studentId || '', studentName: me.name || '',
      branchCode: batches[0].branchCode || me.branchCode || '',
      batchId: b.batchId && isId(b.batchId) ? b.batchId : null,
      batchIds: batches.map((x) => x._id), batchCodes: batches.map((x) => x.code),
      fromDate: from, toDate: to, days, type, reason
    });
    broadcastRealtimeEvent('leave_updated');
    return res.status(201).json({ success: true, message: 'Leave request sent. You will see the reply here.', data: view(doc) });
  } catch (error) {
    console.error('[applyLeave Error]:', error.message);
    return fail(res, 500, 'Could not send the leave request');
  }
};

export const cancelMyLeave = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Request not found');
    const doc = await LeaveRequest.findOneAndUpdate(
      { _id: req.params.id, studentRef: req.student._id, status: 'pending' },
      { $set: { status: 'cancelled' } },
      { new: true }
    );
    if (!doc) return fail(res, 409, 'Only a request that is still waiting can be cancelled');
    broadcastRealtimeEvent('leave_updated');
    return res.json({ success: true, message: 'Request cancelled', data: view(doc) });
  } catch (error) {
    console.error('[cancelMyLeave Error]:', error.message);
    return fail(res, 500, 'Could not cancel the request');
  }
};

// ---------------------------------------------------------------------------
// STAFF
// ---------------------------------------------------------------------------
const staffFilter = async (req) => {
  const f = { ...scope(req) };
  if (isTeacherScoped(req)) f.batchIds = { $in: await teacherBatchIds(req) };
  return f;
};

export const listLeaves = async (req, res) => {
  try {
    const base = await staffFilter(req);
    const status = ['pending', 'approved', 'rejected', 'cancelled', 'all'].includes(req.query.status) ? req.query.status : 'pending';
    const filter = status === 'all' ? base : { ...base, status };
    const [rows, pending] = await Promise.all([
      LeaveRequest.find(filter).sort(status === 'pending' ? { fromDate: 1 } : { createdAt: -1 }).limit(200).lean(),
      LeaveRequest.countDocuments({ ...base, status: 'pending' })
    ]);
    return res.json({ success: true, data: rows.map(view), pending, today: istToday() });
  } catch (error) {
    console.error('[listLeaves Error]:', error.message);
    return fail(res, 500, 'Could not load leave requests');
  }
};

/** Write "leave" for class days up to today; never over present / late. */
const markLeaveDays = async (leave, req) => {
  const today = istToday();
  const last = leave.toDate < today ? leave.toDate : today;
  if (leave.fromDate > last) return 0;
  const batches = await Batch.find({ _id: { $in: leave.batchIds }, students: leave.studentRef }).select('days branchCode').lean();
  const ops = [];
  for (const b of batches) {
    const dates = classDays(leave.fromDate, last, [b]);
    if (!dates.length) continue;
    const existing = await Attendance.find({ studentRef: leave.studentRef, batchId: b._id, date: { $in: dates } }).select('date status').lean();
    const byDate = new Map(existing.map((r) => [r.date, r]));
    for (const date of dates) {
      const r = byDate.get(date);
      if (r && ['present', 'late', 'leave'].includes(r.status)) continue;
      ops.push({
        updateOne: {
          filter: { studentRef: leave.studentRef, batchId: b._id, date },
          update: {
            $set: { status: 'leave', note: 'Leave approved', source: 'staff', auditStatus: 'approved', markedBy: req.admin?._id || null, markedByName: staffName(req) },
            $setOnInsert: { studentId: leave.studentId, studentName: leave.studentName, branchCode: b.branchCode || leave.branchCode }
          },
          upsert: true
        }
      });
    }
  }
  if (!ops.length) return 0;
  const r = await Attendance.bulkWrite(ops, { ordered: false });
  return (r.upsertedCount || 0) + (r.modifiedCount || 0);
};

export const decideLeave = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Request not found');
    const decision = req.body?.decision;
    if (!['approved', 'rejected'].includes(decision)) return fail(res, 400, 'Decision must be approved or rejected');
    const note = cleanText(String(req.body?.note || '')).trim().slice(0, 300);
    if (decision === 'rejected' && note.length < 3) return fail(res, 400, 'Write why the leave is rejected');

    const base = await staffFilter(req);
    const leave = await LeaveRequest.findOne({ _id: req.params.id, ...base });
    if (!leave || !canSeeBranch(req, leave.branchCode)) return fail(res, 404, 'Request not found');
    if (leave.status !== 'pending') return fail(res, 409, `This request is already ${leave.status}`);

    // claim it first so two staff cannot decide it at the same time
    const claimed = await LeaveRequest.findOneAndUpdate(
      { _id: leave._id, status: 'pending' },
      { $set: { status: decision, decisionNote: note, decidedBy: req.admin?._id || null, decidedByName: staffName(req), decidedAt: new Date() } },
      { new: true }
    );
    if (!claimed) return fail(res, 409, 'Someone else just decided this request');
    if (decision === 'approved') {
      claimed.markedDays = await markLeaveDays(claimed, req);
      await claimed.save();
      broadcastRealtimeEvent('attendance_updated');
    }
    broadcastRealtimeEvent('leave_updated');
    await recordAuditLog({
      action: 'LEAVE_DECIDE', admin: req.admin, targetType: 'Student', targetId: claimed.studentId || String(claimed.studentRef),
      details: { decision, from: claimed.fromDate, to: claimed.toDate, markedDays: claimed.markedDays }, req
    }).catch(() => {});
    return res.json({
      success: true,
      message: decision === 'approved'
        ? `Leave approved${claimed.markedDays ? ` · ${claimed.markedDays} day(s) marked as leave in attendance` : ''}`
        : 'Leave rejected',
      data: view(claimed)
    });
  } catch (error) {
    console.error('[decideLeave Error]:', error.message);
    return fail(res, 500, 'Could not save the decision');
  }
};

/** Approved leaves covering a date, for the attendance sheet: Map studentRef → leave */
export const approvedLeavesOn = async (batchId, date) => {
  const rows = await LeaveRequest.find({ batchIds: new mongoose.Types.ObjectId(String(batchId)), status: 'approved', fromDate: { $lte: date }, toDate: { $gte: date } })
    .select('studentRef fromDate toDate type reason').lean();
  return new Map(rows.map((l) => [String(l.studentRef), { from: l.fromDate, to: l.toDate, type: l.type, reason: l.reason }]));
};

// Work-queue group (notifications page and sidebar badge)
registerLeaveGroup(async (req) => {
  const base = await staffFilter(req);
  const [count, rows] = await Promise.all([
    LeaveRequest.countDocuments({ ...base, status: 'pending' }),
    LeaveRequest.find({ ...base, status: 'pending' }).sort({ fromDate: 1 }).limit(5).lean()
  ]);
  return {
    key: 'leave', tab: 'academic-attendance', tone: 'amber',
    title: 'Student leave requests', action: 'Approve or reject in Attendance → Leave',
    count,
    items: rows.map((l) => ({ id: String(l._id), title: `${l.studentName} · ${l.days} day(s)`, sub: `${l.fromDate}${l.toDate !== l.fromDate ? ` to ${l.toDate}` : ''} · ${String(l.reason).slice(0, 80)}`, at: l.createdAt }))
  };
});
