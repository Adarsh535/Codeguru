/**
 * STAFF ID CARD
 * One record per staff member. The staff member applies (details + photo) →
 * status "pending" → the Master Admin approves (card number + validity) or
 * rejects with a reason. Only an approved card is shown to the staff member.
 * A rejected or revoked card can be applied for again.
 */
import mongoose from 'mongoose';

export const STAFF_CARD_STATUSES = ['pending', 'approved', 'rejected', 'revoked'];

const staffIdCardSchema = new mongoose.Schema({
  adminRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true, unique: true },
  branchCode: { type: String, default: '', uppercase: true, trim: true },
  status: { type: String, enum: STAFF_CARD_STATUSES, default: 'pending' },
  cardNo: { type: String, trim: true },

  // what prints on the card (staff fills it, owner can correct the designation on approval)
  name: { type: String, required: true, trim: true },
  designation: { type: String, default: '', trim: true },
  phone: { type: String, default: '', trim: true },
  email: { type: String, default: '', lowercase: true, trim: true },
  bloodGroup: { type: String, default: '', trim: true },
  emergencyContact: { type: String, default: '', trim: true },
  address: { type: String, default: '', trim: true },

  photo: {
    mime: { type: String, default: 'image/jpeg' },
    data: { type: Buffer, default: null }
  },

  requestedAt: { type: Date, default: Date.now },
  decidedAt: { type: Date, default: null },
  decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  decidedByName: { type: String, default: '' },
  rejectReason: { type: String, default: '' },
  issuedOn: { type: Date, default: null },
  validTill: { type: Date, default: null }
}, { timestamps: true });

staffIdCardSchema.index({ cardNo: 1 }, { unique: true, sparse: true });
staffIdCardSchema.index({ status: 1, requestedAt: -1 });

export const StaffIdCard = mongoose.models.StaffIdCard || mongoose.model('StaffIdCard', staffIdCardSchema);
