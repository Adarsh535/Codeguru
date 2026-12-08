/**
 * ============================================================================
 * CONTROLLER: TESTS, MARKS & PROGRESS NOTES (teachingController.js)  module: batches
 * ============================================================================
 *   GET    /api/teaching/assessments?batchId     list (with marks summary)
 *   POST   /api/teaching/assessments             { batchId, title, kind, date, maxMarks, description }
 *   GET    /api/teaching/assessments/:id         marks grid: every student of the batch
 *   PUT    /api/teaching/assessments/:id         { title?, kind?, date?, maxMarks?, description?, published?, marks?:[{studentRef, score, absent, remark}] }
 *   DELETE /api/teaching/assessments/:id
 *   GET    /api/teaching/notes?batchId&studentRef&kind&status
 *   POST   /api/teaching/notes                   { batchId, studentRef, kind, rating, text }
 *   PUT    /api/teaching/notes/:id/review        { status: done|rejected, reviewNote }   (certificates:add)
 *   DELETE /api/teaching/notes/:id               own note, or batches:delete
 *   GET    /api/teaching/me                      student: published marks + teacher remarks
 * Teachers (ownBatchesOnly) work only inside batches where they are the teacher.
 */

import mongoose from 'mongoose';
import { Batch } from '../../models/Academic.js';
import { Student } from '../../models/Student.js';
import { Assessment, StudentNote, ASSESSMENT_KINDS, NOTE_KINDS } from '../../models/Teaching.js';
import { recordAuditLog } from '../../services/auditService.js';
import { broadcastRealtimeEvent } from '../../services/realtimeService.js';
import { cleanText } from '../../utils/sanitizeInput.js';
import { isId, fail, istToday, isDateKey, scope, staffName, pageParams } from '../../services/opsHelpers.js';
import { ownBatchFilter, isTeacherScoped } from '../../services/teacherScope.js';

const text = (v, max = 200) => cleanText(String(v ?? '')).trim().slice(0, max);
const can = (req, module, action) => Boolean(req.access?.isOwner || (req.access?.permissions?.[module] || []).includes(action));

/** Batch the caller may work with (branch reach + teacher's own batches), or null */
const reachBatch = (req, id) => (isId(id) ? Batch.findOne({ _id: id, ...scope(req), ...ownBatchFilter(req) }).lean() : null);

/** Mongo filter of every batch in reach (for lists without a batchId) */
const reachBatchIds = async (req) => {
  const rows = await Batch.find({ ...scope(req), ...ownBatchFilter(req) }).select('_id').lean();
  return rows.map((b) => b._id);
};

const summary = (a) => {
  const entered = (a.marks || []).filter((m) => m.score !== null && m.score !== undefined && !m.absent);
  const total = entered.reduce((n, m) => n + m.score, 0);
  return {
    entered: entered.length,
    absent: (a.marks || []).filter((m) => m.absent).length,
    average: entered.length ? Math.round((total / entered.length) * 10) / 10 : null,
    highest: entered.length ? Math.max(...entered.map((m) => m.score)) : null
  };
};

const publicAssessment = (a, batch) => ({
  id: a._id,
  batchId: a.batchId,
  batchCode: batch?.code || '',
  batchName: batch?.name || '',
  title: a.title,
  kind: a.kind,
  date: a.date,
  maxMarks: a.maxMarks,
  description: a.description || '',
  published: Boolean(a.published),
  createdByName: a.createdByName || '',
  updatedByName: a.updatedByName || '',
  createdAt: a.createdAt,
  updatedAt: a.updatedAt,
  ...summary(a)
});

const readAssessmentBody = (body, current) => {
  const data = {};
  const has = (k) => body[k] !== undefined;
  if (!current || has('title')) {
    data.title = text(body.title, 150);
    if (data.title.length < 2) return { error: 'Test name is required' };
  }
  if (has('kind') || !current) {
    const kind = String(body.kind || 'test');
    if (!ASSESSMENT_KINDS.includes(kind)) return { error: 'Type must be test, assignment, quiz or project' };
    data.kind = kind;
  }
  if (has('date') || !current) {
    const date = body.date ? String(body.date).slice(0, 10) : istToday();
    if (!isDateKey(date)) return { error: 'Date must be YYYY-MM-DD' };
    data.date = date;
  }
  if (has('maxMarks') || !current) {
    const max = Number(body.maxMarks);
    if (!Number.isFinite(max) || max < 1 || max > 1000) return { error: 'Maximum marks must be between 1 and 1000' };
    data.maxMarks = Math.round(max * 100) / 100;
  }
  if (has('description')) data.description = text(body.description, 1000);
  if (has('published')) data.published = Boolean(body.published);
  return { data };
};

// ---------------------------------------------------------------------------
// ASSESSMENTS
// ---------------------------------------------------------------------------

export const listAssessments = async (req, res) => {
  try {
    const filter = {};
    if (req.query.batchId) {
      const batch = await reachBatch(req, req.query.batchId);
      if (!batch) return fail(res, 404, 'Batch not found');
      filter.batchId = batch._id;
    } else {
      filter.batchId = { $in: await reachBatchIds(req) };
    }
    const { page, limit, skip } = pageParams(req, 50);
    const [items, total] = await Promise.all([
      Assessment.find(filter).sort({ date: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      Assessment.countDocuments(filter)
    ]);
    const batches = await Batch.find({ _id: { $in: [...new Set(items.map((a) => String(a.batchId)))] } }).select('code name').lean();
    const byId = new Map(batches.map((b) => [String(b._id), b]));
    return res.json({
      success: true,
      data: items.map((a) => ({ ...publicAssessment(a, byId.get(String(a.batchId))), canDelete: String(a.createdBy || '') === String(req.admin._id) || can(req, 'batches', 'delete') })),
      total, page, pages: Math.max(1, Math.ceil(total / limit))
    });
  } catch (error) {
    console.error('[listAssessments Error]:', error.message);
    return fail(res, 500, 'Failed to load tests');
  }
};

export const createAssessment = async (req, res) => {
  try {
    const body = req.body || {};
    const batch = await reachBatch(req, body.batchId);
    if (!batch) return fail(res, 404, 'Batch not found');
    const { data, error } = readAssessmentBody(body, null);
    if (error) return fail(res, 400, error);
    const a = await Assessment.create({
      ...data, batchId: batch._id, branchCode: batch.branchCode,
      createdBy: req.admin._id, createdByName: staffName(req), updatedByName: staffName(req)
    });
    await recordAuditLog({
      action: 'ASSESSMENT_SAVE', admin: req.admin, targetType: 'Batch', targetId: batch.code,
      details: { created: a.title, kind: a.kind, maxMarks: a.maxMarks }, req
    });
    broadcastRealtimeEvent('assessments_updated');
    return res.status(201).json({ success: true, message: `${a.title} created`, data: publicAssessment(a, batch) });
  } catch (error) {
    console.error('[createAssessment Error]:', error.message);
    return fail(res, 500, 'Failed to create test');
  }
};

/** Assessment + its batch, only when the batch is in reach */
const loadAssessment = async (req, id) => {
  if (!isId(id)) return {};
  const a = await Assessment.findById(id);
  if (!a) return {};
  const batch = await reachBatch(req, a.batchId);
  return batch ? { a, batch } : {};
};

export const getAssessment = async (req, res) => {
  try {
    const { a, batch } = await loadAssessment(req, req.params.id);
    if (!a) return fail(res, 404, 'Test not found');
    const students = await Student.find({ _id: { $in: batch.students || [] } }).select('studentId name').sort({ name: 1 }).lean();
    const byStudent = new Map((a.marks || []).map((m) => [String(m.studentRef), m]));
    // Students who left the batch but already have marks stay in the list
    const inBatch = new Set(students.map((s) => String(s._id)));
    const rows = [
      ...students.map((s) => ({ s, m: byStudent.get(String(s._id)), left: false })),
      ...(a.marks || []).filter((m) => !inBatch.has(String(m.studentRef)))
        .map((m) => ({ s: { _id: m.studentRef, studentId: m.studentId, name: m.studentName }, m, left: true }))
    ];
    return res.json({
      success: true,
      data: {
        ...publicAssessment(a, batch),
        canDelete: String(a.createdBy || '') === String(req.admin._id) || can(req, 'batches', 'delete'),
        marks: rows.map(({ s, m, left }) => ({
          studentRef: s._id,
          studentId: s.studentId || '',
          name: s.name,
          score: m?.score ?? null,
          absent: Boolean(m?.absent),
          remark: m?.remark || '',
          leftBatch: left
        }))
      }
    });
  } catch (error) {
    console.error('[getAssessment Error]:', error.message);
    return fail(res, 500, 'Failed to load test');
  }
};

export const updateAssessment = async (req, res) => {
  try {
    const { a, batch } = await loadAssessment(req, req.params.id);
    if (!a) return fail(res, 404, 'Test not found');
    const body = req.body || {};
    const { data, error } = readAssessmentBody(body, a);
    if (error) return fail(res, 400, error);
    Object.assign(a, data);

    if (body.marks !== undefined) {
      if (!Array.isArray(body.marks) || body.marks.length > 500) return fail(res, 400, 'Marks must be a list');
      const allowed = new Set([...(batch.students || []).map(String), ...(a.marks || []).map((m) => String(m.studentRef))]);
      const existing = new Map((a.marks || []).map((m) => [String(m.studentRef), m.toObject ? m.toObject() : m]));
      const ids = body.marks.map((m) => String(m?.studentRef || ''));
      if (ids.some((id) => !isId(id) || !allowed.has(id))) return fail(res, 400, 'A student in the marks list is not in this batch');
      const students = await Student.find({ _id: { $in: ids } }).select('studentId name').lean();
      const info = new Map(students.map((s) => [String(s._id), s]));
      for (const m of body.marks) {
        const id = String(m.studentRef);
        const absent = Boolean(m.absent);
        let score = m.score === '' || m.score === null || m.score === undefined ? null : Number(m.score);
        if (absent) score = null;
        if (score !== null && (!Number.isFinite(score) || score < 0 || score > a.maxMarks)) {
          const who = info.get(id)?.name || existing.get(id)?.studentName || 'a student';
          return fail(res, 400, `Marks for ${who} must be between 0 and ${a.maxMarks}`);
        }
        existing.set(id, {
          studentRef: new mongoose.Types.ObjectId(id),
          studentId: info.get(id)?.studentId || existing.get(id)?.studentId || '',
          studentName: info.get(id)?.name || existing.get(id)?.studentName || '',
          score: score === null ? null : Math.round(score * 100) / 100,
          absent,
          remark: text(m.remark, 300)
        });
      }
      a.marks = [...existing.values()];
    }
    // Marks must be inside the (possibly lowered) maximum
    const over = (a.marks || []).find((m) => m.score !== null && m.score > a.maxMarks);
    if (over) return fail(res, 400, `${over.studentName || 'A student'} has ${over.score} marks, more than the maximum ${a.maxMarks}`);

    a.updatedByName = staffName(req);
    await a.save();
    await recordAuditLog({
      action: 'ASSESSMENT_SAVE', admin: req.admin, targetType: 'Batch', targetId: batch.code,
      details: { title: a.title, published: a.published, marksSaved: body.marks ? body.marks.length : 0 }, req
    });
    broadcastRealtimeEvent('assessments_updated');
    return res.json({ success: true, message: 'Saved', data: publicAssessment(a, batch) });
  } catch (error) {
    console.error('[updateAssessment Error]:', error.message);
    return fail(res, 500, 'Failed to save test');
  }
};

export const deleteAssessment = async (req, res) => {
  try {
    const { a, batch } = await loadAssessment(req, req.params.id);
    if (!a) return fail(res, 404, 'Test not found');
    const own = a.createdBy && String(a.createdBy) === String(req.admin._id);
    if (!own && !can(req, 'batches', 'delete')) return fail(res, 403, 'You can delete only the tests you created');
    await a.deleteOne();
    await recordAuditLog({
      action: 'ASSESSMENT_DELETE', admin: req.admin, targetType: 'Batch', targetId: batch.code,
      details: { title: a.title, date: a.date }, req
    });
    broadcastRealtimeEvent('assessments_updated');
    return res.json({ success: true, message: 'Test deleted' });
  } catch (error) {
    console.error('[deleteAssessment Error]:', error.message);
    return fail(res, 500, 'Failed to delete test');
  }
};

// ---------------------------------------------------------------------------
// PROGRESS NOTES & COURSE-COMPLETE RECOMMENDATIONS
// ---------------------------------------------------------------------------

const publicNote = (n) => ({
  id: n._id,
  studentRef: n.studentRef,
  studentId: n.studentId || '',
  studentName: n.studentName || '',
  batchId: n.batchId,
  batchCode: n.batchCode || '',
  courseName: n.courseName || '',
  kind: n.kind,
  rating: n.rating ?? null,
  text: n.text,
  status: n.status,
  reviewNote: n.reviewNote || '',
  reviewedByName: n.reviewedByName || '',
  reviewedAt: n.reviewedAt,
  addedBy: n.addedBy,
  addedByName: n.addedByName || '',
  createdAt: n.createdAt
});

export const listNotes = async (req, res) => {
  try {
    const filter = {};
    if (req.query.batchId) {
      const batch = await reachBatch(req, req.query.batchId);
      if (!batch) return fail(res, 404, 'Batch not found');
      filter.batchId = batch._id;
    } else {
      filter.batchId = { $in: await reachBatchIds(req) };
    }
    if (req.query.studentRef) {
      if (!isId(req.query.studentRef)) return fail(res, 400, 'Invalid student');
      filter.studentRef = new mongoose.Types.ObjectId(String(req.query.studentRef));
    }
    if (NOTE_KINDS.includes(String(req.query.kind))) filter.kind = String(req.query.kind);
    if (['open', 'done', 'rejected'].includes(String(req.query.status))) filter.status = String(req.query.status);
    const { page, limit, skip } = pageParams(req, 50);
    const [items, total, openCompleted] = await Promise.all([
      StudentNote.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      StudentNote.countDocuments(filter),
      StudentNote.countDocuments({ batchId: filter.batchId, kind: 'completed', status: 'open' })
    ]);
    return res.json({
      success: true,
      data: items.map((n) => ({ ...publicNote(n), mine: String(n.addedBy || '') === String(req.admin._id), canDelete: String(n.addedBy || '') === String(req.admin._id) || can(req, 'batches', 'delete') })),
      total, page, pages: Math.max(1, Math.ceil(total / limit)),
      openCompleted,
      canReview: can(req, 'certificates', 'add') && !isTeacherScoped(req)
    });
  } catch (error) {
    console.error('[listNotes Error]:', error.message);
    return fail(res, 500, 'Failed to load notes');
  }
};

export const addNote = async (req, res) => {
  try {
    const body = req.body || {};
    const batch = await reachBatch(req, body.batchId);
    if (!batch) return fail(res, 404, 'Batch not found');
    if (!isId(body.studentRef) || !(batch.students || []).some((s) => String(s) === String(body.studentRef))) {
      return fail(res, 400, 'This student is not in the batch');
    }
    const kind = NOTE_KINDS.includes(String(body.kind)) ? String(body.kind) : 'progress';
    const note = text(body.text, 1500);
    if (note.length < 3) return fail(res, 400, 'Please write the note');
    let rating = null;
    if (body.rating !== undefined && body.rating !== null && body.rating !== '') {
      rating = parseInt(body.rating, 10);
      if (!(rating >= 1 && rating <= 5)) return fail(res, 400, 'Rating must be 1 to 5');
    }
    if (kind === 'completed') {
      const dup = await StudentNote.exists({ studentRef: body.studentRef, batchId: batch._id, kind: 'completed', status: { $in: ['open', 'done'] } });
      if (dup) return fail(res, 409, 'Course complete is already sent for this student in this batch');
    }
    const student = await Student.findById(body.studentRef).select('studentId name').lean();
    if (!student) return fail(res, 404, 'Student not found');
    const n = await StudentNote.create({
      studentRef: student._id, studentId: student.studentId || '', studentName: student.name,
      batchId: batch._id, batchCode: batch.code, courseName: batch.courseName, branchCode: batch.branchCode,
      kind, rating, text: note, addedBy: req.admin._id, addedByName: staffName(req)
    });
    await recordAuditLog({
      action: 'STUDENT_NOTE', admin: req.admin, targetType: 'Student', targetId: student.studentId || String(student._id),
      details: { kind, rating, batch: batch.code }, req
    });
    broadcastRealtimeEvent('student_notes_updated');
    const message = kind === 'completed' ? 'Course complete sent to admin for certificate' : 'Note saved';
    return res.status(201).json({ success: true, message, data: publicNote(n) });
  } catch (error) {
    console.error('[addNote Error]:', error.message);
    return fail(res, 500, 'Failed to save note');
  }
};

export const reviewNote = async (req, res) => {
  try {
    if (isTeacherScoped(req)) return fail(res, 403, 'Only the admin can approve course completion');
    if (!isId(req.params.id)) return fail(res, 404, 'Note not found');
    const n = await StudentNote.findById(req.params.id);
    if (!n || !(await reachBatch(req, n.batchId))) return fail(res, 404, 'Note not found');
    if (n.kind !== 'completed') return fail(res, 400, 'Only course-complete requests need review');
    const status = String(req.body?.status || '');
    if (!['done', 'rejected', 'open'].includes(status)) return fail(res, 400, 'Status must be done or rejected');
    const reviewNoteText = text(req.body?.reviewNote, 300);
    if (status === 'rejected' && reviewNoteText.length < 3) return fail(res, 400, 'Please write why it is rejected');
    n.status = status;
    n.reviewNote = reviewNoteText;
    n.reviewedByName = status === 'open' ? '' : staffName(req);
    n.reviewedAt = status === 'open' ? null : new Date();
    await n.save();
    await recordAuditLog({
      action: 'STUDENT_NOTE_REVIEW', admin: req.admin, targetType: 'Student', targetId: n.studentId || String(n.studentRef),
      details: { status, batch: n.batchCode, note: reviewNoteText }, req
    });
    broadcastRealtimeEvent('student_notes_updated');
    return res.json({ success: true, message: status === 'done' ? 'Marked as certificate done' : 'Updated', data: publicNote(n) });
  } catch (error) {
    console.error('[reviewNote Error]:', error.message);
    return fail(res, 500, 'Failed to update');
  }
};

export const deleteNote = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Note not found');
    const n = await StudentNote.findById(req.params.id);
    if (!n || !(await reachBatch(req, n.batchId))) return fail(res, 404, 'Note not found');
    const own = n.addedBy && String(n.addedBy) === String(req.admin._id);
    if (!own && !can(req, 'batches', 'delete')) return fail(res, 403, 'You can delete only your own notes');
    if (n.kind === 'completed' && n.status === 'done') return fail(res, 409, 'Certificate is already done for this request');
    await n.deleteOne();
    broadcastRealtimeEvent('student_notes_updated');
    return res.json({ success: true, message: 'Note deleted' });
  } catch (error) {
    console.error('[deleteNote Error]:', error.message);
    return fail(res, 500, 'Failed to delete note');
  }
};

// ---------------------------------------------------------------------------
// STUDENT PORTAL
// ---------------------------------------------------------------------------

/** Published tests with the student's own marks (never other students' marks) */
export const myResults = async (req, res) => {
  try {
    const me = req.student._id;
    const batches = await Batch.find({ students: me }).select('_id code name courseName').lean();
    const items = await Assessment.find({
      published: true,
      $or: [{ batchId: { $in: batches.map((b) => b._id) } }, { 'marks.studentRef': me }]
    }).sort({ date: -1 }).limit(100).lean();
    const byBatch = new Map(batches.map((b) => [String(b._id), b]));
    return res.json({
      success: true,
      data: items.map((a) => {
        const m = (a.marks || []).find((x) => String(x.studentRef) === String(me));
        return {
          id: a._id,
          title: a.title,
          kind: a.kind,
          date: a.date,
          maxMarks: a.maxMarks,
          batchCode: byBatch.get(String(a.batchId))?.code || '',
          courseName: byBatch.get(String(a.batchId))?.courseName || '',
          score: m?.score ?? null,
          absent: Boolean(m?.absent),
          remark: m?.remark || '',
          average: summary(a).average
        };
      })
    });
  } catch (error) {
    console.error('[myResults Error]:', error.message);
    return fail(res, 500, 'Failed to load your results');
  }
};
