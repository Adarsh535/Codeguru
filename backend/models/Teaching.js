/**
 * MODEL: TEACHING (Teaching.js)                                   module: batches
 *   Assessment  → a test / assignment / quiz / project for one batch, with marks per student
 *   StudentNote → teacher's progress note about a student; kind "completed" = course finished,
 *                 recommend certificate (the admin marks it done or rejected)
 */
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;
const opts = { timestamps: true };

export const ASSESSMENT_KINDS = ['test', 'assignment', 'quiz', 'project'];
export const NOTE_KINDS = ['progress', 'concern', 'completed'];
export const NOTE_STATUSES = ['open', 'done', 'rejected'];

const markSchema = new mongoose.Schema({
  studentRef: { type: ObjectId, ref: 'Student', required: true },
  studentId: { type: String, default: '' },
  studentName: { type: String, default: '' },
  score: { type: Number, default: null },     // null = not entered yet
  absent: { type: Boolean, default: false },
  remark: { type: String, default: '' }
}, { _id: false });

const assessmentSchema = new mongoose.Schema({
  batchId: { type: ObjectId, ref: 'Batch', required: true },
  branchCode: { type: String, default: '', uppercase: true },
  title: { type: String, required: true, trim: true },
  kind: { type: String, enum: ASSESSMENT_KINDS, default: 'test' },
  date: { type: String, required: true },     // YYYY-MM-DD (IST)
  maxMarks: { type: Number, required: true, min: 1 },
  description: { type: String, default: '' },
  published: { type: Boolean, default: false }, // students see their marks only when published
  marks: { type: [markSchema], default: [] },
  createdBy: { type: ObjectId, ref: 'Admin', default: null },
  createdByName: { type: String, default: '' },
  updatedByName: { type: String, default: '' }
}, opts);
assessmentSchema.index({ batchId: 1, date: -1 });
assessmentSchema.index({ 'marks.studentRef': 1 });

export const Assessment = mongoose.models.Assessment || mongoose.model('Assessment', assessmentSchema);

const studentNoteSchema = new mongoose.Schema({
  studentRef: { type: ObjectId, ref: 'Student', required: true },
  studentId: { type: String, default: '' },
  studentName: { type: String, default: '' },
  batchId: { type: ObjectId, ref: 'Batch', required: true },
  batchCode: { type: String, default: '' },
  courseName: { type: String, default: '' },
  branchCode: { type: String, default: '', uppercase: true },
  kind: { type: String, enum: NOTE_KINDS, default: 'progress' },
  rating: { type: Number, default: null, min: 1, max: 5 }, // 1 weak … 5 excellent
  text: { type: String, required: true },
  status: { type: String, enum: NOTE_STATUSES, default: 'open' }, // used for "completed"
  reviewNote: { type: String, default: '' },
  reviewedByName: { type: String, default: '' },
  reviewedAt: { type: Date, default: null },
  addedBy: { type: ObjectId, ref: 'Admin', default: null },
  addedByName: { type: String, default: '' }
}, opts);
studentNoteSchema.index({ studentRef: 1, createdAt: -1 });
studentNoteSchema.index({ batchId: 1, createdAt: -1 });
studentNoteSchema.index({ kind: 1, status: 1 });

export const StudentNote = mongoose.models.StudentNote || mongoose.model('StudentNote', studentNoteSchema);
