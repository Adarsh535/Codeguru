/**
 * ============================================================================
 * MONGOOSE MODEL: AUDIT LOG (AuditLog.js)
 * ============================================================================
 * Immutable system action audit trail.
 * Records administrative modifications, deletions, role changes, and content edits:
 * - Who (kisne): adminId, adminEmail, adminName
 * - What (kya): action, targetType, targetId, details
 * - When (kab): timestamp (createdAt)
 */

import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema({
  action: {
    type: String,
    required: true,
    enum: [
      'USER_DELETE',
      'ROLE_CHANGE',
      'CONTENT_EDIT',
      'SETTINGS_UPDATE',
      'CREDENTIAL_UPDATE',
      'SECURITY_LOCKOUT',
      'ENROLLMENT_DELETE',
      'LEAD_DELETE',
      'STUDENT_UPDATE',
      'STUDENT_DELETE',
      'LEAD_UPDATE',
      'LEAD_ASSIGN',
      'LEAD_CALL',
      'STAFF_CREATE',
      'STAFF_PASSWORD_VIEW',
      'STAFF_ATTENDANCE',
      'STAFF_UPDATE',
      'STAFF_DEACTIVATE',
      'STAFF_DELETE',
      'ROLE_CREATE',
      'ROLE_UPDATE',
      'ROLE_DELETE',
      'BRANCH_CREATE',
      'BRANCH_UPDATE',
      'BRANCH_DELETE',
      'ADMISSION_CREATE',
      'ADMISSION_UPDATE',
      'ADMISSION_APPROVE',
      'ADMISSION_REJECT',
      'BATCH_CREATE',
      'BATCH_UPDATE',
      'BATCH_DELETE',
      'BATCH_STUDENTS',
      'TOPIC_ADD',
      'SALARY_PROFILE',
      'SALARY_GENERATE',
      'SALARY_EDIT',
      'SALARY_APPROVE',
      'SALARY_PAY',
      'SALARY_PAYMENT_DELETE',
      'SALARY_ADVANCE',
      'SALARY_QUERY',
      'ASSESSMENT_SAVE',
      'ASSESSMENT_DELETE',
      'STUDENT_NOTE',
      'STUDENT_NOTE_REVIEW',
      'TOPIC_DELETE',
      'ATTENDANCE_MARK',
      'ATTENDANCE_AUDIT',
      'PAYMENT_CREATE',
      'PAYMENT_CANCEL',
      'EXPENSE_CREATE',
      'EXPENSE_DELETE',
      'CERT_ISSUE',
      'CERT_REVOKE',
      'PLACEMENT_CREATE',
      'PLACEMENT_UPDATE',
      'PLACEMENT_DELETE',
      'DATABASE_BACKUP',
      'TWO_FACTOR_ENABLE',
      'TWO_FACTOR_DISABLE',
      'LEAVE_DECIDE',
      'WHATSAPP_SEND',
      'WHATSAPP_BROADCAST',
      'STAFF_IDCARD_APPLY',
      'STAFF_IDCARD_REAPPLY',
      'STAFF_IDCARD_APPROVE',
      'STAFF_IDCARD_REJECT',
      'STAFF_IDCARD_REVOKE'
    ]
  },
  adminId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Admin',
    default: null
  },
  adminEmail: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
    default: 'system@codegurru.in'
  },
  adminName: {
    type: String,
    default: 'Administrator'
  },
  targetType: {
    type: String,
    required: true // 'User', 'Student', 'Admin', 'Course', 'Banner', 'Settings', etc.
  },
  targetId: {
    type: String,
    default: null
  },
  details: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  ip: {
    type: String,
    default: '127.0.0.1'
  },
  userAgent: {
    type: String,
    default: ''
  }
}, {
  timestamps: true // Provides createdAt (kab) and updatedAt
});

// Index for fast query by action, target, and timestamp
auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });
auditLogSchema.index({ adminEmail: 1, createdAt: -1 });

export const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);
