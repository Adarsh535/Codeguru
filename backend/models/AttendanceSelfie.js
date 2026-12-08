/**
 * MODEL: ATTENDANCE SELFIE (AttendanceSelfie.js)
 * Small JPEG a student takes when self punching in. Kept private in the
 * database (no public URL) and only shown to staff in the audit queue.
 * Removed automatically after 60 days — the audit is done by then.
 */
import mongoose from 'mongoose';

const KEEP_DAYS = 60;

const attendanceSelfieSchema = new mongoose.Schema({
  attendanceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Attendance', default: null },
  studentRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  branchCode: { type: String, default: '', uppercase: true },
  mime: { type: String, default: 'image/jpeg' },
  data: { type: Buffer, required: true },
  createdAt: { type: Date, default: Date.now, expires: KEEP_DAYS * 24 * 3600 }
});
attendanceSelfieSchema.index({ attendanceId: 1 });

export const AttendanceSelfie = mongoose.models.AttendanceSelfie || mongoose.model('AttendanceSelfie', attendanceSelfieSchema);
