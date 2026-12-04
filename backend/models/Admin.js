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
  lastLoginAt: { type: Date, default: null }
}, {
  timestamps: true
});

adminSchema.index({ createdBy: 1 });
adminSchema.index({ branchCode: 1 });

export const Admin = mongoose.models.Admin || mongoose.model('Admin', adminSchema);
