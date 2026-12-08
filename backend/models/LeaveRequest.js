/**
 * STUDENT LEAVE REQUEST
 * A student asks for leave from the portal; a teacher / staff member with
 * attendance rights approves or rejects it. Approved days show as "leave" in
 * attendance (past days are written at once, later days are filled in on the
 * attendance sheet of that day).
 * batchId null = every batch the student is in.
 */
import mongoose from 'mongoose';

const ObjectId = mongoose.Schema.Types.ObjectId;

export const LEAVE_TYPES = ['sick', 'family', 'exam', 'other'];
export const LEAVE_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'];

const leaveRequestSchema = new mongoose.Schema({
  studentRef: { type: ObjectId, ref: 'Student', required: true },
  studentId: { type: String, default: '' },
  studentName: { type: String, default: '' },
  branchCode: { type: String, default: '', uppercase: true },
  batchId: { type: ObjectId, ref: 'Batch', default: null },
  batchIds: { type: [ObjectId], default: [] },   // batches it applies to (for teacher scoping / sheet lookup)
  batchCodes: { type: [String], default: [] },
  fromDate: { type: String, required: true },     // YYYY-MM-DD (IST)
  toDate: { type: String, required: true },
  days: { type: Number, default: 1 },
  type: { type: String, enum: LEAVE_TYPES, default: 'other' },
  reason: { type: String, default: '' },
  status: { type: String, enum: LEAVE_STATUSES, default: 'pending' },
  decisionNote: { type: String, default: '' },
  decidedBy: { type: ObjectId, ref: 'Admin', default: null },
  decidedByName: { type: String, default: '' },
  decidedAt: { type: Date, default: null },
  markedDays: { type: Number, default: 0 }        // attendance rows written as "leave" on approval
}, { timestamps: true });

leaveRequestSchema.index({ studentRef: 1, createdAt: -1 });
leaveRequestSchema.index({ status: 1, branchCode: 1, createdAt: -1 });
leaveRequestSchema.index({ batchIds: 1, status: 1, fromDate: 1, toDate: 1 });

export const LeaveRequest = mongoose.models.LeaveRequest || mongoose.model('LeaveRequest', leaveRequestSchema);
