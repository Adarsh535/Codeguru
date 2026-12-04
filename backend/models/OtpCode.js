import mongoose from 'mongoose';

/**
 * ============================================================================
 * MONGOOSE MODEL: ONE-TIME PASSWORD (OtpCode.js)
 * ============================================================================
 * One document per mobile number. Only a SHA-256 hash of the code is stored.
 * A code is accepted only before `codeExpiresAt`; MongoDB deletes the whole
 * document once `expiresAt` has passed (TTL index).
 */

const otpSchema = new mongoose.Schema({
  phone: { type: String, required: true },
  codeHash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  lastSentAt: { type: Date, default: Date.now },
  // Daily send counter (resets when `sendDay` changes)
  sendDay: { type: String, default: '' },
  sendCount: { type: Number, default: 0 },
  // The code itself is only valid until this time (a few minutes)
  codeExpiresAt: { type: Date, required: true },
  // Document is kept for 24h (so the daily send limit survives), then auto-deleted
  expiresAt: { type: Date, required: true }
}, {
  collection: 'otps',
  timestamps: true
});

// Match the indexes that already exist on the production `otps` collection
otpSchema.index({ phone: 1 });
otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const OtpCode = mongoose.models.OtpCode || mongoose.model('OtpCode', otpSchema);
