/**
 * ============================================================================
 * CONTROLLER: ATTENDANCE (attendanceController.js)
 * ============================================================================
 * Rules (from the portal plan, section 5):
 *  - Staff mark a batch's attendance day by day (one row per student per day).
 *  - Students may self-punch; those rows wait in an audit queue until a
 *    teacher/admin approves, queries or rejects them.
 *  - A student only ever sees approved rows.
 *  - Percentage = (present + late) / (present + late + absent) × 100;
 *    approved leave is left out of the count.
 *  - Everything is limited to the staff member's branch.
 */

import mongoose from 'mongoose';
import { Attendance, Batch } from '../../models/Academic.js';
import { Student } from '../../models/Student.js';
import { recordAuditLog } from '../../services/auditService.js';
import { broadcastRealtimeEvent } from '../../services/realtimeService.js';
import { cleanText } from '../../utils/sanitizeInput.js';
import { isId, fail, istToday, isDateKey, scope, canSeeBranch, staffName } from '../../services/opsHelpers.js';
import { isTeacherScoped, ownBatchFilter, teacherBatchIds } from '../../services/teacherScope.js';
import { approvedLeavesOn } from './leaveController.js';

const STATUSES = ['present', 'absent', 'late', 'leave'];
const AUDIT_DECISIONS = ['approved', 'query', 'rejected'];
const MAX_ENTRIES = 500;
const MAX_RANGE_DAYS = 400;

/** YYYY-MM-DD that is also a real calendar date */
const isRealDate = (s) => {
  if (!isDateKey(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
const shiftDays = (key, days) => {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000);

const toObjectId = (v) => new mongoose.Types.ObjectId(String(v));

/** Percentage from counts; null when there is nothing to count yet */
export const percentFrom = ({ present = 0, late = 0, absent = 0 }) => {
  const denom = present + late + absent;
  return denom ? Math.round(((present + late) / denom) * 100) : null;
};

/**
 * Approved attendance totals for one student in one batch (all dates).
 * Used by certificate eligibility.
 * → { present, late, absent, leave, counted, percent } (percent 0 when nothing recorded)
 */
export const attendancePercent = async (studentRef, batchId) => {
  const out = { present: 0, late: 0, absent: 0, leave: 0, counted: 0, percent: 0 };
  if (!isId(studentRef) || !isId(batchId)) return out;
  const rows = await Attendance.aggregate([
    { $match: { studentRef: toObjectId(studentRef), batchId: toObjectId(batchId), auditStatus: 'approved' } },
    { $group: { _id: '$status', n: { $sum: 1 } } }
  ]);
  for (const r of rows) if (STATUSES.includes(r._id)) out[r._id] = r.n;
  out.counted = out.present + out.late + out.absent;
  out.percent = percentFrom(out) ?? 0;
  return out;
};

/** Batch by id, only when it is inside the caller's branch reach */
const loadBatch = async (req, batchId) => {
  if (!isId(batchId)) return null;
  const batch = await Batch.findById(batchId).lean();
  if (!batch || !canSeeBranch(req, batch.branchCode)) return null;
  // Teachers: only batches where they are the teacher
  if (isTeacherScoped(req) && String(batch.teacherId || '') !== String(req.admin._id)) return null;
  return batch;
};

const batchStudents = (batch) =>
  Student.find({ _id: { $in: batch.students || [] } })
    .select('name studentId branchCode status')
    .sort({ name: 1 })
    .lean();

// ---------------------------------------------------------------------------
// STAFF
// ---------------------------------------------------------------------------

/** GET /api/attendance/batches → batches for the picker */
export const listAttendanceBatches = async (req, res) => {
  try {
    const batches = await Batch.find({ ...scope(req), ...ownBatchFilter(req), status: { $ne: 'cancelled' } })
      .select('code name courseName branchCode status students teacherName startTime endTime')
      .sort({ status: 1, code: 1 })
      .lean();
    return res.json({
      success: true,
      data: batches.map((b) => ({
        id: b._id,
        code: b.code,
        name: b.name,
        courseName: b.courseName,
        branchCode: b.branchCode,
        status: b.status,
        teacherName: b.teacherName || '',
        timing: b.startTime && b.endTime ? `${b.startTime}-${b.endTime}` : '',
        studentCount: (b.students || []).length
      }))
    });
  } catch (error) {
    console.error('[listAttendanceBatches Error]:', error.message);
    return fail(res, 500, 'Could not load batches.');
  }
};

/** GET /api/attendance/sheet?batchId&date → every student with that day's row (or null) */
export const getSheet = async (req, res) => {
  try {
    const date = String(req.query.date || istToday());
    if (!isRealDate(date)) return fail(res, 400, 'Date must be YYYY-MM-DD.');
    const batch = await loadBatch(req, req.query.batchId);
    if (!batch) return fail(res, 404, 'Batch not found.');

    const [students, records, leaves] = await Promise.all([
      batchStudents(batch),
      Attendance.find({ batchId: batch._id, date }).lean(),
      approvedLeavesOn(batch._id, date)
    ]);
    const byStudent = new Map(records.map((r) => [String(r.studentRef), r]));
    return res.json({
      success: true,
      batch: { id: batch._id, code: batch.code, name: batch.name, courseName: batch.courseName, branchCode: batch.branchCode },
      date,
      isFuture: date > istToday(),
      data: students.map((s) => {
        const r = byStudent.get(String(s._id));
        return {
          studentRef: s._id,
          studentId: s.studentId || '',
          name: s.name,
          leave: leaves.get(String(s._id)) || null,
          record: r ? {
            id: r._id,
            status: r.status,
            note: r.note || '',
            source: r.source,
            auditStatus: r.auditStatus,
            auditNote: r.auditNote || '',
            punchInAt: r.punchIn?.at || null,
            punchOutAt: r.punchOut?.at || null,
            markedByName: r.markedByName || ''
          } : null
        };
      })
    });
  } catch (error) {
    console.error('[getSheet Error]:', error.message);
    return fail(res, 500, 'Could not load the attendance sheet.');
  }
};

/** PUT /api/attendance/sheet { batchId, date, entries:[{studentRef, status, note}] } */
export const saveSheet = async (req, res) => {
  try {
    const body = req.body || {};
    const date = String(body.date || '');
    if (!isRealDate(date)) return fail(res, 400, 'Date must be YYYY-MM-DD.');
    if (date > istToday()) return fail(res, 400, 'Attendance cannot be marked for a future date.');
    const batch = await loadBatch(req, body.batchId);
    if (!batch) return fail(res, 404, 'Batch not found.');

    const entries = Array.isArray(body.entries) ? body.entries : [];
    if (!entries.length) return fail(res, 400, 'Nothing to save.');
    if (entries.length > MAX_ENTRIES) return fail(res, 400, `At most ${MAX_ENTRIES} students at a time.`);

    const members = new Set((batch.students || []).map(String));
    const seen = new Set();
    const clean = [];
    const notInBatch = [];
    for (const e of entries) {
      const ref = String(e?.studentRef || '');
      const status = String(e?.status || '').toLowerCase();
      if (!isId(ref) || !members.has(ref)) { notInBatch.push(ref); continue; }
      if (!STATUSES.includes(status)) return fail(res, 400, 'Status must be present, absent, late or leave.');
      if (seen.has(ref)) continue;
      seen.add(ref);
      clean.push({ ref, status, note: cleanText(String(e?.note || '')).slice(0, 200) });
    }
    if (notInBatch.length) {
      return fail(res, 400, `${notInBatch.length} student(s) are not in this batch.`, { notInBatch });
    }

    const students = await Student.find({ _id: { $in: clean.map((c) => c.ref) } }).select('name studentId').lean();
    const info = new Map(students.map((s) => [String(s._id), s]));
    const markedByName = staffName(req);

    const result = await Attendance.bulkWrite(clean.map((c) => ({
      updateOne: {
        filter: { studentRef: toObjectId(c.ref), batchId: batch._id, date },
        update: {
          $set: {
            status: c.status,
            note: c.note,
            source: 'staff',
            auditStatus: 'approved',
            auditNote: '',
            branchCode: batch.branchCode || '',
            studentId: info.get(c.ref)?.studentId || '',
            studentName: info.get(c.ref)?.name || '',
            markedBy: req.admin?._id || null,
            markedByName
          }
        },
        upsert: true
      }
    })), { ordered: false });

    const counts = STATUSES.reduce((acc, s) => ({ ...acc, [s]: clean.filter((c) => c.status === s).length }), {});
    await recordAuditLog({
      action: 'ATTENDANCE_MARK',
      admin: req.admin,
      targetType: 'Batch',
      targetId: batch._id,
      details: { batchCode: batch.code, date, total: clean.length, ...counts, created: result.upsertedCount || 0, updated: result.modifiedCount || 0 },
      req
    });
    broadcastRealtimeEvent('attendance');
    return res.json({
      success: true,
      message: `Attendance saved for ${clean.length} student${clean.length === 1 ? '' : 's'}.`,
      saved: clean.length,
      created: result.upsertedCount || 0,
      updated: result.modifiedCount || 0,
      counts
    });
  } catch (error) {
    console.error('[saveSheet Error]:', error.message);
    return fail(res, 500, 'Could not save attendance.');
  }
};

/** GET /api/attendance/report?batchId&from&to → per-student totals and % */
export const getReport = async (req, res) => {
  try {
    const batch = await loadBatch(req, req.query.batchId);
    if (!batch) return fail(res, 404, 'Batch not found.');
    const to = String(req.query.to || istToday());
    const from = String(req.query.from || shiftDays(to, -29));
    if (!isRealDate(from) || !isRealDate(to)) return fail(res, 400, 'Dates must be YYYY-MM-DD.');
    if (from > to) return fail(res, 400, '"From" date must be before "to" date.');
    if (daysBetween(from, to) > MAX_RANGE_DAYS) return fail(res, 400, `Pick a range of at most ${MAX_RANGE_DAYS} days.`);

    const [students, rows, days] = await Promise.all([
      batchStudents(batch),
      Attendance.aggregate([
        { $match: { batchId: batch._id, date: { $gte: from, $lte: to }, auditStatus: 'approved' } },
        { $group: { _id: { s: '$studentRef', st: '$status' }, n: { $sum: 1 } } }
      ]),
      Attendance.distinct('date', { batchId: batch._id, date: { $gte: from, $lte: to } })
    ]);
    const totals = new Map();
    for (const r of rows) {
      const key = String(r._id.s);
      if (!totals.has(key)) totals.set(key, { present: 0, late: 0, absent: 0, leave: 0 });
      if (STATUSES.includes(r._id.st)) totals.get(key)[r._id.st] = r.n;
    }
    const data = students.map((s) => {
      const t = totals.get(String(s._id)) || { present: 0, late: 0, absent: 0, leave: 0 };
      return { studentRef: s._id, studentId: s.studentId || '', name: s.name, ...t, percent: percentFrom(t) };
    });
    return res.json({
      success: true,
      batch: { id: batch._id, code: batch.code, name: batch.name, courseName: batch.courseName },
      from,
      to,
      classDays: days.length,
      data
    });
  } catch (error) {
    console.error('[getReport Error]:', error.message);
    return fail(res, 500, 'Could not build the report.');
  }
};

/** GET /api/attendance/audit?status=pending → student self-punches waiting for audit */
export const listAuditQueue = async (req, res) => {
  try {
    const status = String(req.query.status || 'pending');
    if (!['pending', 'query', 'approved', 'rejected'].includes(status)) return fail(res, 400, 'Unknown audit status.');
    const filter = { ...scope(req), source: 'student', auditStatus: status };
    if (req.query.batchId) {
      if (!isId(req.query.batchId)) return fail(res, 400, 'Invalid batch.');
      filter.batchId = toObjectId(req.query.batchId);
    }
    if (isTeacherScoped(req)) {
      const mine = (await teacherBatchIds(req)).map(String);
      if (filter.batchId && !mine.includes(String(filter.batchId))) return fail(res, 404, 'Batch not found.');
      if (!filter.batchId) filter.batchId = { $in: mine.map(toObjectId) };
    }
    const rows = await Attendance.find(filter).sort({ date: -1, createdAt: -1 }).limit(300).lean();
    const batches = await Batch.find({ _id: { $in: [...new Set(rows.map((r) => String(r.batchId)))] } })
      .select('code name').lean();
    const batchOf = new Map(batches.map((b) => [String(b._id), b]));
    return res.json({
      success: true,
      data: rows.map((r) => ({
        id: r._id,
        studentRef: r.studentRef,
        studentId: r.studentId || '',
        studentName: r.studentName || '',
        batchId: r.batchId,
        batchCode: batchOf.get(String(r.batchId))?.code || '',
        batchName: batchOf.get(String(r.batchId))?.name || '',
        branchCode: r.branchCode || '',
        date: r.date,
        status: r.status,
        note: r.note || '',
        auditStatus: r.auditStatus,
        auditNote: r.auditNote || '',
        punchIn: r.punchIn || null,
        punchOut: r.punchOut || null,
        flags: r.flags || []
      }))
    });
  } catch (error) {
    console.error('[listAuditQueue Error]:', error.message);
    return fail(res, 500, 'Could not load the audit queue.');
  }
};

/** POST /api/attendance/:id/audit { auditStatus: approved|query|rejected, auditNote } */
export const auditRecord = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Attendance record not found.');
    const decision = String(req.body?.auditStatus || '');
    if (!AUDIT_DECISIONS.includes(decision)) return fail(res, 400, 'Decision must be approved, query or rejected.');
    const auditNote = cleanText(String(req.body?.auditNote || '')).slice(0, 300);
    if (decision !== 'approved' && auditNote.length < 3) {
      return fail(res, 400, 'Please write a short note for the student.');
    }
    const rec = await Attendance.findById(req.params.id);
    if (!rec || !canSeeBranch(req, rec.branchCode)) return fail(res, 404, 'Attendance record not found.');
    if (isTeacherScoped(req) && !(await teacherBatchIds(req)).map(String).includes(String(rec.batchId))) {
      return fail(res, 404, 'Attendance record not found.');
    }
    if (rec.source !== 'student') return fail(res, 400, 'Only student self-punches go through audit.');

    const before = rec.auditStatus;
    rec.auditStatus = decision;
    rec.auditNote = auditNote;
    await rec.save();

    await recordAuditLog({
      action: 'ATTENDANCE_AUDIT',
      admin: req.admin,
      targetType: 'Attendance',
      targetId: rec._id,
      details: { studentId: rec.studentId, date: rec.date, from: before, to: decision, note: auditNote },
      req
    });
    broadcastRealtimeEvent('attendance');
    return res.json({ success: true, message: `Marked ${decision}.`, data: { id: rec._id, auditStatus: rec.auditStatus, auditNote: rec.auditNote } });
  } catch (error) {
    console.error('[auditRecord Error]:', error.message);
    return fail(res, 500, 'Could not update the record.');
  }
};

// ---------------------------------------------------------------------------
// STUDENT
// ---------------------------------------------------------------------------

/** GET /api/attendance/me → own approved rows (last 60 days) + per-batch % */
export const getMyAttendance = async (req, res) => {
  try {
    const me = req.student._id;
    const today = istToday();
    const since = shiftDays(today, -60);
    const [records, waiting, batches] = await Promise.all([
      Attendance.find({ studentRef: me, auditStatus: 'approved', date: { $gte: since } })
        .select('batchId date status note source').sort({ date: -1 }).lean(),
      Attendance.find({ studentRef: me, auditStatus: { $in: ['pending', 'query'] }, date: { $gte: since } })
        .select('batchId date auditStatus auditNote').sort({ date: -1 }).lean(),
      Batch.find({ students: me }).select('code name courseName status').lean()
    ]);
    const summary = await Promise.all(batches.map(async (b) => ({
      batchId: b._id,
      code: b.code,
      name: b.name,
      courseName: b.courseName,
      status: b.status,
      ...(await attendancePercent(me, b._id))
    })));
    return res.json({
      success: true,
      since,
      batches: summary,
      records: records.map((r) => ({ batchId: r.batchId, date: r.date, status: r.status, note: r.note || '', source: r.source })),
      // Own punches still waiting for a teacher (status hidden until approved)
      awaitingAudit: waiting.map((r) => ({ batchId: r.batchId, date: r.date, auditStatus: r.auditStatus, auditNote: r.auditNote || '' }))
    });
  } catch (error) {
    console.error('[getMyAttendance Error]:', error.message);
    return fail(res, 500, 'Could not load your attendance.');
  }
};
