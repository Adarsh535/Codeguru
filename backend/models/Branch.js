/**
 * ============================================================================
 * MONGOOSE MODEL: BRANCH (Branch.js)
 * ============================================================================
 * Code Guru branches. `code` (AYD, LKO) goes into student IDs and decides
 * which branch's data a staff member can see. The public site lists them too.
 */

import mongoose from 'mongoose';

const branchSchema = new mongoose.Schema({
  title: { type: String, required: true },
  code: { type: String, uppercase: true, trim: true },
  address: { type: String, default: '' },
  city: { type: String, default: '' },
  category: { type: String, default: 'REGIONAL BRANCH & CAMPUS' },
  phone: { type: String, default: '+91 72388 29360' },
  email: { type: String, default: 'info@codegurru.in' },
  gstNo: { type: String, default: '' },
  billSeries: { type: String, default: '' },
  managerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
  // Student self punch-in (GPS geofence + selfie). Off until the branch location is set.
  lat: { type: Number, default: null },
  lng: { type: Number, default: null },
  punchRadiusM: { type: Number, default: 150, min: 30, max: 1000 },
  studentPunch: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true }
}, {
  timestamps: true
});

branchSchema.index({ code: 1 }, { unique: true, partialFilterExpression: { code: { $type: 'string' } } });

export const Branch = mongoose.models.Branch || mongoose.model('Branch', branchSchema);
