/**
 * MODEL: STUDENT PHOTO (StudentPhoto.js)
 * Passport-style photo a student adds for the ID card. Small JPEG kept
 * privately in the database (no public URL); one per student.
 */
import mongoose from 'mongoose';

const studentPhotoSchema = new mongoose.Schema({
  studentRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true, unique: true },
  mime: { type: String, default: 'image/jpeg' },
  data: { type: Buffer, required: true },
  // staff can lock a checked photo so it is not changed again
  locked: { type: Boolean, default: false }
}, { timestamps: true });

export const StudentPhoto = mongoose.models.StudentPhoto || mongoose.model('StudentPhoto', studentPhotoSchema);
