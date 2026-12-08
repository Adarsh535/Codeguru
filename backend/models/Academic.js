/**
 * ============================================================================
 * MONGOOSE MODELS: ACADEMIC & OPERATIONS (Academic.js)
 * ============================================================================
 * Portal modules from the plan, all tied to the Student (Code Guru ID) and a
 * branch code:
 *   Admission  → counselling form, fee plan, approval        (module: admissions)
 *   Batch      → course batch with teacher, timing, students  (module: batches)
 *   BatchTopic → daily topic / update for a batch             (module: batches)
 *   Attendance → one row per student per batch per day       (module: attendance)
 *   Payment    → fee received, receipt + GST split            (module: finance)
 *   Expense    → branch expense                               (module: finance)
 *   Certificate→ issued certificate, public verification      (module: certificates)
 *   PlacementRecord → job / internship / industry visit       (module: placements)
 *   ChatMessage→ student ↔ staff conversation                 (module: chat)
 * Money is stored in whole rupees (Number).
 */

import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;
const opts = { timestamps: true };

// ---------------------------------------------------------------------------
// BATCH
// ---------------------------------------------------------------------------
const batchSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true }, // AYD-B-0001
  name: { type: String, required: true, trim: true },
  courseName: { type: String, required: true, trim: true },
  branchCode: { type: String, required: true, uppercase: true, trim: true },
  teacherId: { type: ObjectId, ref: 'Admin', default: null },
  teacherName: { type: String, default: '' },
  days: { type: [String], default: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] },
  startTime: { type: String, default: '10:00' }, // HH:mm
  endTime: { type: String, default: '12:00' },
  startDate: { type: Date, default: null },
  endDate: { type: Date, default: null },
  capacity: { type: Number, default: 30 },
  status: { type: String, enum: ['upcoming', 'running', 'completed', 'cancelled'], default: 'upcoming' },
  students: { type: [{ type: ObjectId, ref: 'Student' }], default: [] },
  createdBy: { type: ObjectId, ref: 'Admin', default: null }
}, opts);
batchSchema.index({ branchCode: 1, status: 1 });
batchSchema.index({ students: 1 });
batchSchema.index({ teacherId: 1 });

const batchTopicSchema = new mongoose.Schema({
  batchId: { type: ObjectId, ref: 'Batch', required: true },
  branchCode: { type: String, default: '', uppercase: true },
  date: { type: String, required: true }, // YYYY-MM-DD (IST)
  title: { type: String, required: true, trim: true },
  details: { type: String, default: '' },
  homework: { type: String, default: '' },
  addedBy: { type: ObjectId, ref: 'Admin', default: null },
  addedByName: { type: String, default: '' }
}, opts);
batchTopicSchema.index({ batchId: 1, date: -1 });

// ---------------------------------------------------------------------------
// ADMISSION (counselling form → approval)
// ---------------------------------------------------------------------------
const installmentSchema = new mongoose.Schema({
  no: { type: Number, required: true },
  dueDate: { type: Date, required: true },
  amount: { type: Number, required: true, min: 0 }
}, { _id: false });

const admissionSchema = new mongoose.Schema({
  admissionNo: { type: String, required: true, unique: true }, // ADM-AYD-0001
  studentRef: { type: ObjectId, ref: 'Student', required: true },
  studentId: { type: String, default: '' }, // CG-AYD-0001
  studentName: { type: String, default: '' },
  phone: { type: String, default: '' },
  branchCode: { type: String, required: true, uppercase: true, trim: true },
  leadId: { type: String, default: '' },
  courseName: { type: String, required: true, trim: true },
  batchId: { type: ObjectId, ref: 'Batch', default: null },
  durationMonths: { type: Number, default: 0 },
  feeTotal: { type: Number, default: 0, min: 0 },
  discount: { type: Number, default: 0, min: 0 },
  feeFinal: { type: Number, default: 0, min: 0 },
  installments: { type: [installmentSchema], default: [] },
  isFree: { type: Boolean, default: false }, // free / scholarship course
  scholarshipNote: { type: String, default: '' },
  notes: { type: String, default: '' },
  counsellorId: { type: ObjectId, ref: 'Admin', default: null },
  counsellorName: { type: String, default: '' },
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'cancelled', 'completed'], default: 'pending' },
  approvedBy: { type: ObjectId, ref: 'Admin', default: null },
  approvedByName: { type: String, default: '' },
  approvedAt: { type: Date, default: null },
  rejectReason: { type: String, default: '' },
  enrollmentId: { type: String, default: '' } // Enrollment record shown on the student's My Batch
}, opts);
admissionSchema.index({ branchCode: 1, status: 1, createdAt: -1 });
admissionSchema.index({ studentRef: 1 });

// ---------------------------------------------------------------------------
// ATTENDANCE
// ---------------------------------------------------------------------------
const punchSchema = new mongoose.Schema({
  at: { type: Date, default: null },
  lat: { type: Number, default: null },
  lng: { type: Number, default: null },
  distanceM: { type: Number, default: null },
  accuracyM: { type: Number, default: null },  // GPS accuracy the phone reported
  selfieUrl: { type: String, default: '' },    // 'db:<AttendanceSelfie id>' for stored selfies
  deviceId: { type: String, default: '' },     // random id kept on the student's phone
  device: { type: String, default: '' }        // short browser / phone description
}, { _id: false });

const attendanceSchema = new mongoose.Schema({
  studentRef: { type: ObjectId, ref: 'Student', required: true },
  studentId: { type: String, default: '' },
  studentName: { type: String, default: '' },
  batchId: { type: ObjectId, ref: 'Batch', required: true },
  branchCode: { type: String, default: '', uppercase: true },
  date: { type: String, required: true }, // YYYY-MM-DD (IST)
  status: { type: String, enum: ['present', 'absent', 'late', 'leave'], required: true },
  note: { type: String, default: '' },
  source: { type: String, enum: ['staff', 'student'], default: 'staff' },
  punchIn: { type: punchSchema, default: () => ({}) },
  punchOut: { type: punchSchema, default: () => ({}) },
  // Warnings for the auditor: shared_device, new_device, weak_gps
  flags: { type: [String], default: [] },
  // Student punches need a teacher's audit before the student sees them
  auditStatus: { type: String, enum: ['approved', 'pending', 'query', 'rejected'], default: 'approved' },
  auditNote: { type: String, default: '' },
  markedBy: { type: ObjectId, ref: 'Admin', default: null },
  markedByName: { type: String, default: '' }
}, opts);
attendanceSchema.index({ studentRef: 1, batchId: 1, date: 1 }, { unique: true });
attendanceSchema.index({ batchId: 1, date: 1 });
attendanceSchema.index({ branchCode: 1, date: -1 });

// ---------------------------------------------------------------------------
// FINANCE
// ---------------------------------------------------------------------------
const paymentSchema = new mongoose.Schema({
  receiptNo: { type: String, required: true, unique: true }, // from branch bill series
  branchCode: { type: String, required: true, uppercase: true },
  studentRef: { type: ObjectId, ref: 'Student', required: true },
  studentId: { type: String, default: '' },
  studentName: { type: String, default: '' },
  admissionId: { type: ObjectId, ref: 'Admission', default: null },
  courseName: { type: String, default: '' },
  amount: { type: Number, required: true, min: 1 }, // total received (GST inclusive)
  mode: { type: String, enum: ['cash', 'upi', 'bank', 'card', 'cheque'], default: 'cash' },
  reference: { type: String, default: '' }, // UTR / cheque no
  paidOn: { type: Date, default: Date.now },
  gstRate: { type: Number, default: 0 }, // % (0 when the branch has no GST number)
  taxableAmount: { type: Number, default: 0 },
  cgst: { type: Number, default: 0 },
  sgst: { type: Number, default: 0 },
  gstNo: { type: String, default: '' },
  note: { type: String, default: '' },
  status: { type: String, enum: ['valid', 'cancelled'], default: 'valid' },
  cancelReason: { type: String, default: '' },
  collectedBy: { type: ObjectId, ref: 'Admin', default: null },
  collectedByName: { type: String, default: '' },
  source: { type: String, enum: ['staff', 'online'], default: 'staff' }, // 'online' = via Razorpay checkout
  // Set only when the cancelled receipt's money was actually paid back to the student
  refunded: { type: Boolean, default: false },
  refundAmount: { type: Number, default: 0 },
  refundMode: { type: String, enum: ['', 'cash', 'upi', 'bank', 'card', 'cheque'], default: '' },
  refundReference: { type: String, default: '' },
  refundedAt: { type: Date, default: null },
  refundedBy: { type: ObjectId, ref: 'Admin', default: null },
  refundedByName: { type: String, default: '' }
}, opts);
paymentSchema.index({ branchCode: 1, paidOn: -1 });
paymentSchema.index({ studentRef: 1 });
paymentSchema.index({ admissionId: 1 });
// One receipt per Razorpay payment id, even if two verify calls race each other
paymentSchema.index({ reference: 1 }, { unique: true, partialFilterExpression: { source: 'online' } });

const expenseSchema = new mongoose.Schema({
  branchCode: { type: String, required: true, uppercase: true },
  category: { type: String, required: true, trim: true }, // Rent, Salary, Electricity, Marketing...
  amount: { type: Number, required: true, min: 1 },
  paidOn: { type: Date, default: Date.now },
  mode: { type: String, enum: ['cash', 'upi', 'bank', 'card', 'cheque'], default: 'cash' },
  note: { type: String, default: '' },
  billUrl: { type: String, default: '' },
  addedBy: { type: ObjectId, ref: 'Admin', default: null },
  addedByName: { type: String, default: '' },
  // 'salary' / 'advance' rows are written by payroll (sourceRef = payroll receipt no)
  source: { type: String, enum: ['manual', 'salary', 'advance'], default: 'manual' },
  sourceRef: { type: String, default: '' }
}, opts);
expenseSchema.index({ branchCode: 1, paidOn: -1 });
expenseSchema.index({ source: 1, sourceRef: 1 }, { unique: true, partialFilterExpression: { source: { $in: ['salary', 'advance'] } } });

// ---------------------------------------------------------------------------
// CERTIFICATE
// ---------------------------------------------------------------------------
const certificateSchema = new mongoose.Schema({
  certNo: { type: String, required: true, unique: true }, // CG-AYD-2026-0001
  studentRef: { type: ObjectId, ref: 'Student', required: true },
  studentId: { type: String, default: '' },
  studentName: { type: String, required: true },
  courseName: { type: String, required: true },
  batchId: { type: ObjectId, ref: 'Batch', default: null },
  batchCode: { type: String, default: '' },
  admissionId: { type: ObjectId, ref: 'Admission', default: null },
  branchCode: { type: String, default: '', uppercase: true },
  issueDate: { type: Date, default: Date.now },
  grade: { type: String, default: '' },
  attendancePct: { type: Number, default: 0 },
  status: { type: String, enum: ['issued', 'revoked'], default: 'issued' },
  revokeReason: { type: String, default: '' },
  overrideNote: { type: String, default: '' }, // why it was issued despite failing a rule
  issuedBy: { type: ObjectId, ref: 'Admin', default: null },
  issuedByName: { type: String, default: '' }
}, opts);
certificateSchema.index({ studentRef: 1 });
// one live certificate per admission (stops a double click issuing two)
certificateSchema.index({ admissionId: 1 }, { unique: true, partialFilterExpression: { status: 'issued' } });
certificateSchema.index({ branchCode: 1, issueDate: -1 });

// ---------------------------------------------------------------------------
// CERTIFICATE REQUEST (student applies, staff approves/rejects → issues the Certificate above)
// ---------------------------------------------------------------------------
const certificateRequestSchema = new mongoose.Schema({
  studentRef: { type: ObjectId, ref: 'Student', required: true },
  studentId: { type: String, default: '' },
  studentName: { type: String, required: true },
  admissionId: { type: ObjectId, ref: 'Admission', required: true },
  courseName: { type: String, required: true },
  branchCode: { type: String, default: '', uppercase: true },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  requestedAt: { type: Date, default: Date.now },
  decidedAt: { type: Date, default: null },
  decidedBy: { type: ObjectId, ref: 'Admin', default: null },
  decidedByName: { type: String, default: '' },
  rejectReason: { type: String, default: '' },
  certificateId: { type: ObjectId, ref: 'Certificate', default: null } // set once approved and issued
}, opts);
certificateRequestSchema.index({ studentRef: 1, createdAt: -1 });
certificateRequestSchema.index({ branchCode: 1, status: 1, createdAt: -1 });
// one open request per admission at a time (student can re-apply after a rejection)
certificateRequestSchema.index({ admissionId: 1 }, { unique: true, partialFilterExpression: { status: 'pending' } });

// ---------------------------------------------------------------------------
// PLACEMENT RECORDS (separate from the website's placement posters)
// ---------------------------------------------------------------------------
const placementRecordSchema = new mongoose.Schema({
  kind: { type: String, enum: ['job', 'internship', 'industry_visit'], default: 'job' },
  studentRef: { type: ObjectId, ref: 'Student', default: null }, // empty for a batch industry visit
  studentId: { type: String, default: '' },
  studentName: { type: String, default: '' },
  batchId: { type: ObjectId, ref: 'Batch', default: null },
  branchCode: { type: String, required: true, uppercase: true },
  company: { type: String, required: true, trim: true },
  role: { type: String, default: '' },
  packageLpa: { type: Number, default: 0 }, // lakh per annum, or stipend for internships
  status: { type: String, enum: ['applied', 'interview', 'selected', 'joined', 'rejected', 'planned', 'visited'], default: 'applied' },
  eventDate: { type: Date, default: null }, // interview / joining / visit date
  notes: { type: String, default: '' },
  addedBy: { type: ObjectId, ref: 'Admin', default: null },
  addedByName: { type: String, default: '' }
}, opts);
placementRecordSchema.index({ branchCode: 1, createdAt: -1 });
placementRecordSchema.index({ studentRef: 1 });

// ---------------------------------------------------------------------------
// CHAT (one thread per student; staff of the student's branch reply)
// ---------------------------------------------------------------------------
const chatMessageSchema = new mongoose.Schema({
  studentRef: { type: ObjectId, ref: 'Student', required: true },
  studentId: { type: String, default: '' },
  branchCode: { type: String, default: '', uppercase: true },
  from: { type: String, enum: ['student', 'staff'], required: true },
  staffId: { type: ObjectId, ref: 'Admin', default: null },
  staffName: { type: String, default: '' },
  text: { type: String, default: '', maxlength: 2000 },
  attachmentUrl: { type: String, default: '' },
  readByStaff: { type: Boolean, default: false },
  readByStudent: { type: Boolean, default: false }
}, opts);
chatMessageSchema.index({ studentRef: 1, createdAt: -1 });
chatMessageSchema.index({ branchCode: 1, readByStaff: 1, createdAt: -1 });

const model = (name, schema, collection) => mongoose.models[name] || mongoose.model(name, schema, collection);

export const Batch = model('Batch', batchSchema);
export const BatchTopic = model('BatchTopic', batchTopicSchema);
export const Admission = model('Admission', admissionSchema);
export const Attendance = model('Attendance', attendanceSchema, 'attendance');
export const Payment = model('Payment', paymentSchema);
export const Expense = model('Expense', expenseSchema);
export const Certificate = model('Certificate', certificateSchema);
export const CertificateRequest = model('CertificateRequest', certificateRequestSchema);
export const PlacementRecord = model('PlacementRecord', placementRecordSchema);
export const ChatMessage = model('ChatMessage', chatMessageSchema);
