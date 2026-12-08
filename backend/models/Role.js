/**
 * ============================================================================
 * MONGOOSE MODEL: STAFF ROLE (Role.js)
 * ============================================================================
 * A named set of module permissions, e.g. Counsellor = leads view/add/edit.
 * branchScope "own" limits the staff member to their branch's data;
 * "all" lets them see every branch.
 */

import mongoose from 'mongoose';

const roleSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  // { leads: ['view','add'], students: ['view'] }
  permissions: { type: mongoose.Schema.Types.Mixed, default: {} },
  branchScope: { type: String, enum: ['own', 'all'], default: 'own' },
  // Teachers: see only the batches given to them (and those batches' students)
  ownBatchesOnly: { type: Boolean, default: false },
  isSystem: { type: Boolean, default: false },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null }
}, {
  timestamps: true,
  minimize: false
});

export const Role = mongoose.models.Role || mongoose.model('Role', roleSchema);
