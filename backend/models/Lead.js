/**
 * ============================================================================
 * MONGOOSE MODEL: STUDENT LEAD INQUIRY (Lead.js)
 * ============================================================================
 * Mongoose Schema defining student admission inquiry records in MongoDB.
 * Captures student's city, state, coordinates, and location_source (gps / manual / ip).
 */

import mongoose from 'mongoose';

/** Call results a caller can save. '' = not called yet. */
export const CALL_STATUSES = [
  { key: 'interested', label: 'Interested', leadStatus: 'In Progress' },
  { key: 'call_later', label: 'Call later', leadStatus: 'Contacted' },
  { key: 'not_picked', label: 'Did not pick', leadStatus: 'Contacted' },
  { key: 'not_interested', label: 'Not interested', leadStatus: 'Contacted' },
  { key: 'counselling_ready', label: 'Ready for counselling', leadStatus: 'In Progress' }
];
export const CALL_STATUS_KEYS = ['', ...CALL_STATUSES.map((s) => s.key)];

const leadSchema = new mongoose.Schema({
  leadId: { type: String, unique: true },
  name: { type: String, required: true },
  phone: { type: String, default: '' },
  email: { type: String, default: '' },
  city: { type: String, default: '' },
  state: { type: String, default: '' },
  latitude: { type: Number, default: null },
  longitude: { type: Number, default: null },
  location_source: {
    type: String,
    enum: ['gps', 'manual', 'ip', 'unknown'],
    default: 'unknown'
  },
  location: { type: String, default: '' },
  course: { type: String, default: 'Full Stack Web Development' },
  status: { type: String, enum: ['New', 'Contacted', 'In Progress', 'Enrolled'], default: 'New' },
  notes: { type: String, default: '' },
  // Code Guru student ID once this number has verified OTP (e.g. CG-AYD-0001)
  studentId: { type: String, default: '' },
  // Branch handling this enquiry (AYD, LKO). Empty = default branch.
  branchCode: { type: String, default: '', uppercase: true, trim: true },

  // ---- Calling (Phase 3) ----
  // Caller this lead is given to (round-robin on arrival, or by a manager)
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  assignedName: { type: String, default: '' },
  assignedAt: { type: Date, default: null },
  // Result of the latest call
  callStatus: { type: String, enum: CALL_STATUS_KEYS, default: '' },
  followUpAt: { type: Date, default: null },
  lastCallAt: { type: Date, default: null },
  callCount: { type: Number, default: 0 },
  // Every call, newest last (kept to the last 50)
  calls: [{
    _id: false,
    at: { type: Date, default: Date.now },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    byName: { type: String, default: '' },
    status: { type: String, enum: CALL_STATUS_KEYS, default: '' },
    note: { type: String, default: '' },
    followUpAt: { type: Date, default: null },
    // Lead status change made with this entry (e.g. New -> Contacted)
    fromStatus: { type: String, default: '' },
    leadStatus: { type: String, default: '' }
  }]
}, {
  timestamps: true
});

// Require at least one of phone or email (B20)
leadSchema.pre('validate', function(next) {
  const phone = (this.phone || '').trim();
  const email = (this.email || '').trim();
  if (!phone && !email) {
    this.invalidate('phone', 'Either a contact phone number or email address is required.');
  }
  if (typeof next === 'function') {
    next();
  }
});

// Compound and lookup indexes (Section 2.7)
leadSchema.index({ createdAt: -1 });
leadSchema.index({ status: 1 });
leadSchema.index({ phone: 1 });
leadSchema.index({ studentId: 1 });
leadSchema.index({ assignedTo: 1, followUpAt: 1 });
leadSchema.index({ 'calls.at': -1 });

export const Lead = mongoose.models.Lead || mongoose.model('Lead', leadSchema);
