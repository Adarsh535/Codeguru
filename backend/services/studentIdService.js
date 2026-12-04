/**
 * ============================================================================
 * SERVICE: STUDENT ID GENERATOR (studentIdService.js)
 * ============================================================================
 * Issues permanent Code Guru student IDs: CG-<BRANCH>-<4+ digit serial>
 * e.g. CG-AYD-0001. One atomic counter per branch, so IDs never repeat.
 */

import { Counter } from '../models/Counter.js';

export const getDefaultBranchCode = () =>
  (process.env.DEFAULT_BRANCH_CODE || 'AYD').toString().trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5) || 'AYD';

export const normalizeBranchCode = (code) =>
  (code || '').toString().trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5) || getDefaultBranchCode();

export async function nextStudentId(branchCode) {
  const code = normalizeBranchCode(branchCode);
  const counter = await Counter.findByIdAndUpdate(
    { _id: `studentId:${code}` },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return `CG-${code}-${String(counter.seq).padStart(4, '0')}`;
}

/** Give a student a branch code and ID if they don't have one yet (mutates, does not save). */
export async function ensureStudentId(student) {
  if (student.studentId) return student.studentId;
  if (!student.branchCode) student.branchCode = getDefaultBranchCode();
  student.studentId = await nextStudentId(student.branchCode);
  return student.studentId;
}
