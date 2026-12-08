/**
 * MODEL: CHAT PHOTO (ChatPhoto.js)
 * A photo sent in the student ↔ staff chat (e.g. a screenshot of a code error).
 * Kept private in the database: only the student and staff who can see that
 * student's chat can load it. Removed after a year; the message then shows
 * "Photo no longer available".
 */
import mongoose from 'mongoose';

const KEEP_DAYS = 365;

const chatPhotoSchema = new mongoose.Schema({
  studentRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
  branchCode: { type: String, default: '', uppercase: true },
  mime: { type: String, default: 'image/jpeg' },
  size: { type: Number, default: 0 },
  data: { type: Buffer, required: true },
  createdAt: { type: Date, default: Date.now, expires: KEEP_DAYS * 24 * 3600 }
});
chatPhotoSchema.index({ studentRef: 1 });

export const ChatPhoto = mongoose.models.ChatPhoto || mongoose.model('ChatPhoto', chatPhotoSchema);
