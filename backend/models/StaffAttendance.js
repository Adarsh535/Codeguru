/**
 * MODEL: STAFF ATTENDANCE (StaffAttendance.js)
 * One record per staff member per day (IST). Students' attendance is a different module.
 */
import mongoose from 'mongoose';

export const STAFF_ATT_STATUSES = ['present', 'late', 'half_day', 'leave', 'absent', 'holiday'];

const staffAttendanceSchema = new mongoose.Schema({
  adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
  name: { type: String, default: '' },
  roleName: { type: String, default: '' },
  branchCode: { type: String, default: '', uppercase: true },
  day: { type: String, required: true },               // YYYY-MM-DD (IST)
  checkInAt: { type: Date, default: null },
  checkOutAt: { type: Date, default: null },
  checkInIp: { type: String, default: '' },
  checkOutIp: { type: String, default: '' },
  status: { type: String, enum: STAFF_ATT_STATUSES, default: 'present' },
  lateMinutes: { type: Number, default: 0 },
  earlyLeave: { type: Boolean, default: false },
  earlyReason: { type: String, default: '' },
  autoCheckout: { type: Boolean, default: false },     // staff forgot to check out; closed at shift end
  workedMinutes: { type: Number, default: 0 },
  note: { type: String, default: '' },                 // admin note (leave reason, correction...)
  source: { type: String, enum: ['self', 'admin'], default: 'self' },
  editedByName: { type: String, default: '' },
  editedAt: { type: Date, default: null }
}, { timestamps: true });

staffAttendanceSchema.index({ adminId: 1, day: 1 }, { unique: true });
staffAttendanceSchema.index({ day: 1, branchCode: 1 });

export const StaffAttendance = mongoose.models.StaffAttendance || mongoose.model('StaffAttendance', staffAttendanceSchema);

/** Office timings (one document, key "default"). The owner can change them. */
const staffAttendanceConfigSchema = new mongoose.Schema({
  key: { type: String, default: 'default', unique: true },
  checkInFrom: { type: String, default: '10:00' },     // attendance opens (HH:MM, IST)
  graceMinutes: { type: Number, default: 15 },         // after checkInFrom + grace = late
  checkOutAt: { type: String, default: '18:50' },      // shift end / logout time
  halfDayMinutes: { type: Number, default: 240 },      // worked less than this = half day
  weeklyOff: { type: [Number], default: [0] },         // 0 = Sunday
  holidays: { type: [{ day: String, title: String, _id: false }], default: [] },
  startedOn: { type: String, default: '' },            // first day attendance counts (no "absent" before it)
  updatedByName: { type: String, default: '' }
}, { timestamps: true });

export const StaffAttendanceConfig = mongoose.models.StaffAttendanceConfig || mongoose.model('StaffAttendanceConfig', staffAttendanceConfigSchema);
