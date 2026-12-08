/**
 * ============================================================================
 * MONGOOSE MODEL: ADMIN / STAFF ACCOUNT (Admin.js)
 * ============================================================================
 * Everyone who logs in to the admin panel.
 * - role "Master Admin" = owner: all modules, all branches.
 * - role "Staff" = access comes from roleId (Role) + branchCode, and can never
 *   exceed the access of whoever created them (createdBy chain).
 * - "Admin" / "Counselor" are older accounts kept working as before.
 */

import mongoose from 'mongoose';

export const ADMIN_ROLES = ['Master Admin', 'Admin', 'Counselor', 'Staff'];

const adminSchema = new mongoose.Schema({
  name: { type: String, required: true, default: 'Super Admin' },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, default: '' },
  password: { type: String, required: true },
  // Encrypted copy of the password the owner / manager gave this staff member (owner can view it).
  // Cleared when the staff member changes their own password.
  loginPasswordEnc: { type: String, default: '', select: false },
  passwordSetBy: { type: String, enum: ['', 'admin', 'self'], default: '' },
  role: { type: String, enum: ADMIN_ROLES, default: 'Admin' },
  roleId: { type: mongoose.Schema.Types.ObjectId, ref: 'Role', default: null },
  // Branch code (AYD, LKO). Empty = not tied to a branch (owner / all-branch roles)
  branchCode: { type: String, default: '', uppercase: true, trim: true },
  // "Aage access dene ki power": may create staff below them, never above their own access
  canGrant: { type: Boolean, default: false },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  tokenVersion: { type: Number, default: 0 },
  isActive: { type: Boolean, default: true },
  failedLoginAttempts: { type: Number, default: 0 },
  lockUntil: { type: Date, default: null },
  lastLoginAt: { type: Date, default: null },
  // Two-factor login (authenticator app). Secrets are sealed (utils/secretBox.js), never sent to the client.
  twoFactorEnabled: { type: Boolean, default: false },
  twoFactorEnabledAt: { type: Date, default: null },
  twoFactorSecret: { type: String, default: '', select: false },
  twoFactorPending: { type: String, default: '', select: false },   // during setup, until the first code is confirmed
  twoFactorBackupCodes: { type: [String], default: [], select: false }, // SHA-256 hashes, one-time
  twoFactorLastStep: { type: Number, default: -1, select: false }    // refuses re-use of the same code
}, {
  timestamps: true
});

adminSchema.index({ createdBy: 1 });
adminSchema.index({ branchCode: 1 });

export const Admin = mongoose.models.Admin || mongoose.model('Admin', adminSchema);
