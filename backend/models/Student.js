import mongoose from 'mongoose';

/**
 * ============================================================================
 * MONGOOSE MODEL: STUDENT (Student.js)
 * ============================================================================
 * A student is identified by their mobile number (verified via WhatsApp OTP).
 * On first verification the student receives a permanent Code Guru ID
 * (e.g. CG-AYD-0001) which every other module (batch, attendance, fees,
 * certificate, chat) hangs off.
 */

export const STUDENT_STATUSES = ['registered', 'admitted', 'active', 'completed', 'dropped'];

const studentSchema = new mongoose.Schema({
  // Permanent Code Guru ID, e.g. CG-AYD-0001 (assigned on first OTP verification)
  studentId: { type: String, trim: true },

  // Verified 10-digit Indian mobile number (login identity)
  phone: { type: String, required: true, trim: true },

  name: { type: String, required: true, trim: true },
  // Name exactly as on Aadhaar (filled by counsellor at admission)
  legalName: { type: String, default: '', trim: true },
  email: { type: String, default: '', lowercase: true, trim: true },
  address: { type: String, default: '', trim: true },
  city: { type: String, default: '', trim: true },
  state: { type: String, default: '', trim: true },
  // Only the last 4 digits of Aadhaar are ever stored
  aadhaarLast4: { type: String, default: '', match: [/^(\d{4})?$/, 'aadhaarLast4 must be 4 digits'] },

  // Branch the student belongs to (code is part of the student ID)
  branchCode: { type: String, default: '', uppercase: true, trim: true },
  branch: { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null },

  status: { type: String, enum: STUDENT_STATUSES, default: 'registered' },
  // Portal access ends here (e.g. 3 months for a free course). null = no limit.
  accessValidTill: { type: Date, default: null },
  isActive: { type: Boolean, default: true },

  // Lead this student came from (CRM link)
  leadId: { type: String, default: '' },

  phoneVerifiedAt: { type: Date, default: null },
  lastLoginAt: { type: Date, default: null },
  // Incremented to log the student out of every device
  tokenVersion: { type: Number, default: 0 },

  role: { type: String, default: 'Student', immutable: true }
}, {
  timestamps: true
});

// Same options as the index already in production (unique + sparse) so syncIndexes keeps it
studentSchema.index({ phone: 1 }, { unique: true, sparse: true });
studentSchema.index({ studentId: 1 }, { unique: true, sparse: true });
studentSchema.index({ status: 1, createdAt: -1 });
studentSchema.index({ branchCode: 1, createdAt: -1 });

studentSchema.methods.toPublicJSON = function toPublicJSON() {
  return {
    id: this._id.toString(),
    studentId: this.studentId || '',
    name: this.name,
    legalName: this.legalName || '',
    phone: this.phone,
    email: this.email || '',
    address: this.address || '',
    city: this.city || '',
    state: this.state || '',
    branchCode: this.branchCode || '',
    status: this.status,
    accessValidTill: this.accessValidTill,
    createdAt: this.createdAt,
    role: 'Student'
  };
};

export const Student = mongoose.models.Student || mongoose.model('Student', studentSchema);
