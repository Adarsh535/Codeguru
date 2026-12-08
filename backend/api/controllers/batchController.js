/**
 * ============================================================================
 * CONTROLLER: BATCHES & DAILY TOPICS (batchController.js)       module: batches
 * ============================================================================
 *   GET    /api/batches                 list (status, q, branch) + student counts
 *   GET    /api/batches/me              student: own batches + last 10 topics each
 *   GET    /api/batches/meta/teachers   staff that can be picked as teacher
 *   GET    /api/batches/:id             batch + students + recent topics
 *   POST   /api/batches                 create (code AYD-MERN-01, or AYD-B-0001 without a course code)
 *   PUT    /api/batches/:id             update
 *   DELETE /api/batches/:id             only when no students and no attendance
 *   POST   /api/batches/:id/students    { add: [ids], remove: [ids] }
 *   GET    /api/batches/:id/topics      daily topics
 *   POST   /api/batches/:id/topics      { date, title, details }
 *   DELETE /api/batches/topics/:topicId
 * Every staff query is limited to the staff member's branch (scope / canSeeBranch).
 */

import { Batch, BatchTopic, Attendance, Admission } from '../../models/Academic.js';
import { Student } from '../../models/Student.js';
import { Admin } from '../../models/Admin.js';
import { Role } from '../../models/Role.js';
import { recordAuditLog } from '../../services/auditService.js';
import { broadcastRealtimeEvent } from '../../services/realtimeService.js';
import { getDefaultBranchCode } from '../../services/studentIdService.js';
import { cleanText } from '../../utils/sanitizeInput.js';
import {
  isId, fail, istToday, isDateKey, nextSeq, pad, pickBranch, scope, canSeeBranch,
  getBranch, staffName, searchRegex, pageParams
} from '../../services/opsHelpers.js';
import { isTeacherScoped, ownBatchFilter, maskPhone } from '../../services/teacherScope.js';

export const BATCH_STATUSES = ['upcoming', 'running', 'completed', 'cancelled'];
export const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const text = (v, max = 120) => cleanText(String(v ?? '')).trim().slice(0, max);
const allBranches = (req) => Boolean(req.access?.isOwner || req.access?.branchScope === 'all');
const studentBranch = (s) => (s.branchCode || getDefaultBranchCode()).toUpperCase();

/** "2026-12-04" → Date (UTC midnight); '' → null; invalid → undefined */
const parseDay = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const s = String(v).slice(0, 10);
  if (!isDateKey(s)) return undefined;
  const d = new Date(`${s}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? undefined : d;
};

const publicBatch = (b, extra = {}) => ({
  id: b._id,
  code: b.code,
  name: b.name,
  courseName: b.courseName,
  branchCode: b.branchCode,
  teacherId: b.teacherId || null,
  teacherName: b.teacherName || '',
  days: b.days || [],
  startTime: b.startTime,
  endTime: b.endTime,
  startDate: b.startDate,
  endDate: b.endDate,
  capacity: b.capacity,
  status: b.status,
  studentCount: (b.students || []).length,
  createdAt: b.createdAt,
  updatedAt: b.updatedAt,
  ...extra
});

const publicTopic = (t) => ({
  id: t._id,
  batchId: t.batchId,
  date: t.date,
  title: t.title,
  details: t.details || '',
  homework: t.homework || '',
  addedByName: t.addedByName || '',
  createdAt: t.createdAt
});

/** Batch inside the caller's branch reach, or null */
const findBatch = (req, id) => (isId(id) ? Batch.findOne({ _id: id, ...scope(req), ...ownBatchFilter(req) }) : null);

/** Teacher must be active staff of the batch's branch, or all-branch staff (no branch code) */
const resolveTeacher = async (teacherId, branchCode) => {
  if (!teacherId) return { teacher: null };
  if (!isId(teacherId)) return { error: 'Invalid teacher' };
  const t = await Admin.findById(teacherId).select('name branchCode isActive').lean();
  if (!t || t.isActive === false) return { error: 'Teacher not found or inactive' };
  if (t.branchCode && t.branchCode !== branchCode) return { error: `This teacher belongs to branch ${t.branchCode}` };
  return { teacher: t };
};

/**
 * Reads and validates the editable fields. `current` = existing batch (update) or null (create).
 * Returns { error } or { data }.
 */
const readBatchBody = async (body, branchCode, current) => {
  const data = {};
  const has = (k) => body[k] !== undefined;

  if (!current || has('name')) {
    data.name = text(body.name, 100);
    if (data.name.length < 2) return { error: 'Batch name is required' };
  }
  if (!current || has('courseName')) {
    data.courseName = text(body.courseName, 120);
    if (data.courseName.length < 2) return { error: 'Course name is required' };
  }
  if (has('teacherId')) {
    const { teacher, error } = await resolveTeacher(body.teacherId, branchCode);
    if (error) return { error };
    data.teacherId = teacher ? teacher._id : null;
    data.teacherName = teacher ? teacher.name : '';
  }
  if (has('days')) {
    if (!Array.isArray(body.days)) return { error: 'Days must be a list' };
    data.days = WEEK_DAYS.filter((d) => body.days.includes(d));
    if (!data.days.length) return { error: 'Pick at least one class day' };
  }
  for (const k of ['startTime', 'endTime']) {
    if (has(k)) {
      const v = String(body[k] || '').trim();
      if (!TIME_RE.test(v)) return { error: `${k === 'startTime' ? 'Start' : 'End'} time must be HH:mm` };
      data[k] = v;
    }
  }
  const start = data.startTime ?? current?.startTime ?? '10:00';
  const end = data.endTime ?? current?.endTime ?? '12:00';
  if (end <= start) return { error: 'End time must be after start time' };

  for (const k of ['startDate', 'endDate']) {
    if (has(k)) {
      const d = parseDay(body[k]);
      if (d === undefined) return { error: `Invalid ${k === 'startDate' ? 'start' : 'end'} date` };
      data[k] = d;
    }
  }
  const sd = data.startDate !== undefined ? data.startDate : current?.startDate;
  const ed = data.endDate !== undefined ? data.endDate : current?.endDate;
  if (sd && ed && ed < sd) return { error: 'End date must be after start date' };

  if (has('capacity')) {
    const c = parseInt(body.capacity, 10);
    if (!Number.isFinite(c) || c < 1 || c > 500) return { error: 'Capacity must be between 1 and 500' };
    if (current && c < (current.students || []).length) {
      return { error: `Capacity cannot be less than the ${current.students.length} students already in the batch` };
    }
    data.capacity = c;
  }
  if (has('status')) {
    if (!BATCH_STATUSES.includes(body.status)) return { error: 'Invalid status' };
    data.status = body.status;
  }
  return { data };
};

// ---------------------------------------------------------------------------
// LIST / GET
// ---------------------------------------------------------------------------

export const listBatches = async (req, res) => {
  try {
    const { page, limit, skip } = pageParams(req, 50);
    const and = [scope(req), ownBatchFilter(req)];
    const branch = String(req.query.branch || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (branch && allBranches(req)) and.push({ branchCode: branch });
    const base = { $and: and };

    const filter = { $and: [...and] };
    const status = String(req.query.status || '');
    if (BATCH_STATUSES.includes(status)) filter.$and.push({ status });
    const teacher = String(req.query.teacher || '');
    if (teacher === 'me') filter.$and.push({ teacherId: req.admin._id });
    const q = String(req.query.q || '').trim();
    if (q) {
      const rx = searchRegex(q);
      filter.$and.push({ $or: [{ name: rx }, { code: rx }, { courseName: rx }, { teacherName: rx }] });
    }

    const [items, total, counts] = await Promise.all([
      Batch.find(filter).sort({ status: 1, startDate: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      Batch.countDocuments(filter),
      Batch.aggregate([{ $match: base }, { $group: { _id: '$status', n: { $sum: 1 } } }])
    ]);

    return res.json({
      success: true,
      data: items.map((b) => publicBatch(b)),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      statusCounts: Object.fromEntries(counts.map((c) => [c._id, c.n]))
    });
  } catch (error) {
    console.error('[listBatches Error]:', error.message);
    return fail(res, 500, 'Failed to load batches');
  }
};

export const getBatch = async (req, res) => {
  try {
    const batch = await findBatch(req, req.params.id)?.lean();
    if (!batch) return fail(res, 404, 'Batch not found');

    const scoped = isTeacherScoped(req);
    const [students, topics, attendanceCount] = await Promise.all([
      Student.find({ _id: { $in: batch.students || [] } }).select('studentId name phone status branchCode').sort({ name: 1 }).lean(),
      BatchTopic.find({ batchId: batch._id }).sort({ date: -1, createdAt: -1 }).limit(20).lean(),
      Attendance.countDocuments({ batchId: batch._id })
    ]);

    return res.json({
      success: true,
      data: publicBatch(batch, {
        students: students.map((s) => ({
          id: s._id, studentId: s.studentId || '', name: s.name, phone: scoped ? maskPhone(s.phone) : s.phone, status: s.status, branchCode: s.branchCode || ''
        })),
        topics: topics.map(publicTopic),
        attendanceCount
      })
    });
  } catch (error) {
    console.error('[getBatch Error]:', error.message);
    return fail(res, 500, 'Failed to load batch');
  }
};

// ---------------------------------------------------------------------------
// CREATE / UPDATE / DELETE
// ---------------------------------------------------------------------------

export const createBatch = async (req, res) => {
  try {
    const body = req.body || {};
    const branchCode = pickBranch(req, body.branchCode);
    if (!branchCode) return fail(res, 403, 'Your account is not linked to a branch');
    const branch = await getBranch(branchCode);
    if (!branch || !branch.code) return fail(res, 400, `Branch ${branchCode} does not exist`);
    if (!canSeeBranch(req, branchCode)) return fail(res, 403, 'You cannot add batches to this branch');

    const { data, error } = await readBatchBody(body, branchCode, null);
    if (error) return fail(res, 400, error);

    // Course code from the admin course list (e.g. MERN) → AYD-MERN-01; without one → AYD-B-0001
    const courseCode = String(body.courseCode || '').toUpperCase().trim();
    const code = /^[A-Z0-9]{2,8}$/.test(courseCode) && courseCode !== 'B'
      ? `${branchCode}-${courseCode}-${pad(await nextSeq(`batch:${branchCode}:${courseCode}`), 2)}`
      : `${branchCode}-B-${pad(await nextSeq(`batch:${branchCode}`))}`;
    const batch = await Batch.create({ ...data, code, branchCode, createdBy: req.admin._id });

    await recordAuditLog({
      action: 'BATCH_CREATE', admin: req.admin, targetType: 'Batch', targetId: batch.code,
      details: { name: batch.name, courseName: batch.courseName, branchCode, teacherName: batch.teacherName }, req
    });
    broadcastRealtimeEvent('batches_updated');
    return res.status(201).json({ success: true, message: `Batch ${batch.code} created`, data: publicBatch(batch) });
  } catch (error) {
    console.error('[createBatch Error]:', error.message);
    return fail(res, 500, 'Failed to create batch');
  }
};

export const updateBatch = async (req, res) => {
  try {
    if (isTeacherScoped(req)) return fail(res, 403, 'Teachers cannot change batch details. Ask the admin.');
    const batch = await findBatch(req, req.params.id);
    if (!batch) return fail(res, 404, 'Batch not found');

    const { data, error } = await readBatchBody(req.body || {}, batch.branchCode, batch);
    if (error) return fail(res, 400, error);

    const changes = {};
    for (const [k, v] of Object.entries(data)) {
      const before = batch[k];
      const same = Array.isArray(v)
        ? JSON.stringify(v) === JSON.stringify([...(before || [])])
        : String(before instanceof Date ? before.toISOString() : before ?? '') === String(v instanceof Date ? v.toISOString() : v ?? '');
      if (!same) {
        changes[k] = { from: Array.isArray(before) ? [...before] : before ?? null, to: v };
        batch[k] = v;
      }
    }
    if (!Object.keys(changes).length) return res.json({ success: true, message: 'No changes', data: publicBatch(batch) });

    await batch.save();
    await recordAuditLog({ action: 'BATCH_UPDATE', admin: req.admin, targetType: 'Batch', targetId: batch.code, details: changes, req });
    broadcastRealtimeEvent('batches_updated');
    return res.json({ success: true, message: 'Batch updated', data: publicBatch(batch) });
  } catch (error) {
    console.error('[updateBatch Error]:', error.message);
    return fail(res, 500, 'Failed to update batch');
  }
};

export const deleteBatch = async (req, res) => {
  try {
    if (isTeacherScoped(req)) return fail(res, 403, 'Teachers cannot delete batches');
    const batch = await findBatch(req, req.params.id);
    if (!batch) return fail(res, 404, 'Batch not found');
    if ((batch.students || []).length) return fail(res, 409, 'Remove all students from the batch before deleting it');
    const [attendance, admissions] = await Promise.all([
      Attendance.countDocuments({ batchId: batch._id }),
      Admission.countDocuments({ batchId: batch._id, status: { $in: ['pending', 'approved'] } })
    ]);
    if (attendance) return fail(res, 409, 'This batch has attendance records. Mark it completed or cancelled instead.');
    if (admissions) return fail(res, 409, `${admissions} admission(s) point to this batch. Change them first.`);

    const topics = await BatchTopic.deleteMany({ batchId: batch._id });
    await batch.deleteOne();
    await recordAuditLog({
      action: 'BATCH_DELETE', admin: req.admin, targetType: 'Batch', targetId: batch.code,
      details: { name: batch.name, branchCode: batch.branchCode, topicsDeleted: topics.deletedCount }, req
    });
    broadcastRealtimeEvent('batches_updated');
    return res.json({ success: true, message: `Batch ${batch.code} deleted` });
  } catch (error) {
    console.error('[deleteBatch Error]:', error.message);
    return fail(res, 500, 'Failed to delete batch');
  }
};

// ---------------------------------------------------------------------------
// STUDENTS IN A BATCH
// ---------------------------------------------------------------------------

export const updateBatchStudents = async (req, res) => {
  try {
    if (isTeacherScoped(req)) return fail(res, 403, 'Teachers cannot add or remove students. Ask the admin.');
    const batch = await findBatch(req, req.params.id);
    if (!batch) return fail(res, 404, 'Batch not found');

    const body = req.body || {};
    const toList = (v) => (Array.isArray(v) ? [...new Set(v.map(String))] : []);
    const add = toList(body.add);
    const remove = toList(body.remove);
    if (!add.length && !remove.length) return fail(res, 400, 'Nothing to change');
    if ([...add, ...remove].some((id) => !isId(id))) return fail(res, 400, 'Invalid student id');
    if (add.length + remove.length > 200) return fail(res, 400, 'Too many students in one request');

    const current = new Set((batch.students || []).map(String));
    const toAdd = add.filter((id) => !current.has(id) && !remove.includes(id));
    const toRemove = remove.filter((id) => current.has(id));

    if (toAdd.length) {
      const found = await Student.find({ _id: { $in: toAdd } }).select('name studentId branchCode isActive').lean();
      if (found.length !== toAdd.length) return fail(res, 404, 'One or more students were not found');
      const wrong = found.filter((s) => studentBranch(s) !== batch.branchCode);
      if (wrong.length) {
        return fail(res, 400, `Students of another branch cannot join this batch: ${wrong.map((s) => s.studentId || s.name).join(', ')}`);
      }
      const blocked = found.filter((s) => s.isActive === false);
      if (blocked.length) return fail(res, 400, `Blocked student(s): ${blocked.map((s) => s.studentId || s.name).join(', ')}`);
    }

    const finalCount = current.size - toRemove.length + toAdd.length;
    if (toAdd.length && finalCount > batch.capacity) {
      return fail(res, 400, `Batch is full: capacity ${batch.capacity}, would have ${finalCount} students`);
    }

    if (toRemove.length) {
      await Batch.updateOne({ _id: batch._id }, { $pull: { students: { $in: toRemove } } });
    }
    if (toAdd.length) {
      // Capacity re-checked inside the update so two people adding at once cannot overfill it
      const r = await Batch.updateOne(
        { _id: batch._id, $expr: { $lte: [{ $add: [{ $size: '$students' }, toAdd.length] }, '$capacity'] } },
        { $addToSet: { students: { $each: toAdd } } }
      );
      if (!r.modifiedCount && !r.matchedCount) return fail(res, 409, 'Batch became full. Please refresh and try again.');
    }

    const updated = await Batch.findById(batch._id).lean();
    await recordAuditLog({
      action: 'BATCH_STUDENTS', admin: req.admin, targetType: 'Batch', targetId: batch.code,
      details: { added: toAdd, removed: toRemove, count: updated.students.length }, req
    });
    broadcastRealtimeEvent('batches_updated');
    return res.json({
      success: true,
      message: `${toAdd.length} added, ${toRemove.length} removed`,
      data: publicBatch(updated)
    });
  } catch (error) {
    console.error('[updateBatchStudents Error]:', error.message);
    return fail(res, 500, 'Failed to update batch students');
  }
};

// ---------------------------------------------------------------------------
// DAILY TOPICS
// ---------------------------------------------------------------------------

export const listTopics = async (req, res) => {
  try {
    const batch = await findBatch(req, req.params.id)?.select('_id').lean();
    if (!batch) return fail(res, 404, 'Batch not found');
    const { page, limit, skip } = pageParams(req, 50);
    const filter = { batchId: batch._id };
    const [items, total] = await Promise.all([
      BatchTopic.find(filter).sort({ date: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      BatchTopic.countDocuments(filter)
    ]);
    return res.json({ success: true, data: items.map(publicTopic), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
  } catch (error) {
    console.error('[listTopics Error]:', error.message);
    return fail(res, 500, 'Failed to load topics');
  }
};

export const addTopic = async (req, res) => {
  try {
    const batch = await findBatch(req, req.params.id)?.lean();
    if (!batch) return fail(res, 404, 'Batch not found');
    const body = req.body || {};
    const date = body.date ? String(body.date).slice(0, 10) : istToday();
    if (!isDateKey(date) || Number.isNaN(new Date(`${date}T00:00:00Z`).getTime())) return fail(res, 400, 'Date must be YYYY-MM-DD');
    if (date > istToday()) return fail(res, 400, 'Topic date cannot be in the future');
    const title = text(body.title, 200);
    if (title.length < 2) return fail(res, 400, 'Topic title is required');
    const details = text(body.details, 2000);
    const homework = text(body.homework, 2000);

    const topic = await BatchTopic.create({
      batchId: batch._id, branchCode: batch.branchCode, date, title, details, homework,
      addedBy: req.admin._id, addedByName: staffName(req)
    });
    await recordAuditLog({
      action: 'TOPIC_ADD', admin: req.admin, targetType: 'Batch', targetId: batch.code,
      details: { date, title, homework: homework ? 'yes' : '' }, req
    });
    broadcastRealtimeEvent('batch_topic_added');
    return res.status(201).json({ success: true, message: 'Topic added', data: publicTopic(topic) });
  } catch (error) {
    console.error('[addTopic Error]:', error.message);
    return fail(res, 500, 'Failed to add topic');
  }
};

export const deleteTopic = async (req, res) => {
  try {
    if (!isId(req.params.topicId)) return fail(res, 400, 'Invalid topic id');
    const topic = await BatchTopic.findById(req.params.topicId);
    if (!topic) return fail(res, 404, 'Topic not found');
    const batch = await Batch.findOne({ _id: topic.batchId, ...scope(req), ...ownBatchFilter(req) }).select('code').lean();
    if (!batch) return fail(res, 404, 'Topic not found');
    // Teachers (batches:edit) may delete their own topics; others need batches:delete
    const ownTopic = topic.addedBy && String(topic.addedBy) === String(req.admin._id);
    const canDelete = req.access.isOwner || (req.access.permissions?.batches || []).includes('delete');
    if (!ownTopic && !canDelete) return fail(res, 403, 'You can delete only the topics you added');

    await topic.deleteOne();
    await recordAuditLog({
      action: 'TOPIC_DELETE', admin: req.admin, targetType: 'Batch', targetId: batch.code,
      details: { date: topic.date, title: topic.title }, req
    });
    broadcastRealtimeEvent('batches_updated');
    return res.json({ success: true, message: 'Topic deleted' });
  } catch (error) {
    console.error('[deleteTopic Error]:', error.message);
    return fail(res, 500, 'Failed to delete topic');
  }
};

// ---------------------------------------------------------------------------
// META: TEACHERS
// ---------------------------------------------------------------------------

export const listTeachers = async (req, res) => {
  try {
    if (isTeacherScoped(req)) return res.json({ success: true, data: [{ id: req.admin._id, name: req.admin.name, roleName: req.access.roleName || 'Teacher', isTeacher: true, branchCode: req.admin.branchCode || '' }] });
    const branchCode = pickBranch(req, req.query.branch);
    const filter = { isActive: { $ne: false }, branchCode: { $in: [branchCode, ''] } };
    if (!allBranches(req)) filter.branchCode = { $in: [req.access.branchCode, ''] };
    const staff = await Admin.find(filter).select('name role roleId branchCode').sort({ name: 1 }).lean();
    const roleIds = staff.map((s) => s.roleId).filter(Boolean);
    const roles = await Role.find({ _id: { $in: roleIds } }).select('name key').lean();
    const roleMap = new Map(roles.map((r) => [String(r._id), r]));

    const data = staff.map((s) => {
      const role = s.roleId ? roleMap.get(String(s.roleId)) : null;
      const roleName = s.role === 'Master Admin' ? 'Owner' : role?.name || s.role;
      return { id: s._id, name: s.name, roleName, isTeacher: role?.key === 'teacher', branchCode: s.branchCode || '' };
    }).sort((a, b) => Number(b.isTeacher) - Number(a.isTeacher) || a.name.localeCompare(b.name));

    return res.json({ success: true, data, branchCode });
  } catch (error) {
    console.error('[listTeachers Error]:', error.message);
    return fail(res, 500, 'Failed to load staff');
  }
};

// ---------------------------------------------------------------------------
// STUDENT: MY BATCHES
// ---------------------------------------------------------------------------

export const myBatches = async (req, res) => {
  try {
    const batches = await Batch.find({ students: req.student._id, status: { $ne: 'cancelled' } })
      .sort({ startDate: -1, createdAt: -1 }).lean();
    const data = await Promise.all(batches.map(async (b) => {
      const topics = await BatchTopic.find({ batchId: b._id }).sort({ date: -1, createdAt: -1 }).limit(10).lean();
      return {
        id: b._id,
        code: b.code,
        name: b.name,
        courseName: b.courseName,
        branchCode: b.branchCode,
        teacherName: b.teacherName || '',
        days: b.days || [],
        startTime: b.startTime,
        endTime: b.endTime,
        startDate: b.startDate,
        endDate: b.endDate,
        status: b.status,
        topics: topics.map((t) => ({ id: t._id, date: t.date, title: t.title, details: t.details || '', homework: t.homework || '', addedByName: t.addedByName || '' }))
      };
    }));
    return res.json({ success: true, data });
  } catch (error) {
    console.error('[myBatches Error]:', error.message);
    return fail(res, 500, 'Failed to load your batches');
  }
};
