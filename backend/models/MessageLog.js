/**
 * MESSAGE LOG: every WhatsApp message or email the portal sent or prepared
 * (admission welcome, fee reminder, fee receipt, lead broadcast). Used to
 * avoid repeats and to show staff what went out.
 *
 * channel: cloud   = sent by the WhatsApp Cloud API with an approved template
 *          link    = a wa.me link was prepared for staff to send from their phone
 *          email   = sent by the SMTP email service
 * status:  sent | failed | dry_run (local/dev: nothing was sent) | link
 */
import mongoose from 'mongoose';

const ObjectId = mongoose.Schema.Types.ObjectId;

const messageLogSchema = new mongoose.Schema({
  kind: { type: String, enum: ['welcome', 'fee_reminder', 'fee_receipt', 'broadcast'], required: true },
  channel: { type: String, enum: ['cloud', 'link', 'email'], required: true },
  status: { type: String, enum: ['sent', 'failed', 'dry_run', 'link'], required: true },
  phone: { type: String, default: '' },
  email: { type: String, default: '' },
  name: { type: String, default: '' },
  branchCode: { type: String, default: '', uppercase: true },
  studentRef: { type: ObjectId, ref: 'Student', default: null },
  admissionId: { type: ObjectId, ref: 'Admission', default: null },
  paymentId: { type: ObjectId, ref: 'Payment', default: null },
  leadId: { type: ObjectId, ref: 'Lead', default: null },
  batchKey: { type: String, default: '' },      // groups one broadcast
  template: { type: String, default: '' },
  text: { type: String, default: '' },          // what the message says (for the log)
  messageId: { type: String, default: '' },
  error: { type: String, default: '' },
  auto: { type: Boolean, default: false },      // sent by the server on its own
  byName: { type: String, default: '' },
  byId: { type: ObjectId, ref: 'Admin', default: null }
}, { timestamps: true });

messageLogSchema.index({ kind: 1, admissionId: 1, createdAt: -1 });
messageLogSchema.index({ branchCode: 1, createdAt: -1 });
messageLogSchema.index({ batchKey: 1 });

export const MessageLog = mongoose.models.MessageLog || mongoose.model('MessageLog', messageLogSchema);
