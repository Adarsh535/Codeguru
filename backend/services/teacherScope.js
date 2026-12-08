/**
 * TEACHER SCOPE (teacherScope.js)
 * Roles with "ownBatchesOnly" (the Teacher role) see only the batches where they are the teacher,
 * and only the students inside those batches. Everyone else is unaffected.
 */
import { Batch } from '../models/Academic.js';

/** true when this staff member is limited to their own batches */
export const isTeacherScoped = (req) => Boolean(req?.access && !req.access.isOwner && req.access.ownBatchesOnly);

/** Extra Mongo filter for Batch queries ({} for normal staff) */
export const ownBatchFilter = (req) => (isTeacherScoped(req) ? { teacherId: req.admin._id } : {});

/** Ids of the caller's own batches (only meaningful when scoped) */
export const teacherBatchIds = async (req) => {
  const rows = await Batch.find({ teacherId: req.admin._id }).select('_id').lean();
  return rows.map((b) => b._id);
};

/** Student ids (ObjectId) of every student in the caller's own batches */
export const teacherStudentIds = async (req) => {
  const rows = await Batch.find({ teacherId: req.admin._id }).select('students').lean();
  const seen = new Map();
  for (const b of rows) for (const s of b.students || []) seen.set(String(s), s);
  return [...seen.values()];
};

/** Can the caller work with this batch id? (always true for normal staff) */
export const canUseBatch = async (req, batchId) => {
  if (!isTeacherScoped(req)) return true;
  if (!batchId) return false;
  return Boolean(await Batch.exists({ _id: batchId, teacherId: req.admin._id }));
};

/** Can the caller see this student? (always true for normal staff) */
export const canSeeStudent = async (req, studentId) => {
  if (!isTeacherScoped(req)) return true;
  if (!studentId) return false;
  return Boolean(await Batch.exists({ teacherId: req.admin._id, students: studentId }));
};

/** 9876543210 → 98XXXXXX10 */
export const maskPhone = (p) => {
  const d = String(p || '').replace(/\D/g, '');
  if (d.length < 6) return d ? 'XXXX' : '';
  return `${d.slice(0, 2)}${'X'.repeat(d.length - 4)}${d.slice(-2)}`;
};

export const TEACHER_BLOCKED = 'Teachers can only work inside their own batches';
