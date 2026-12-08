/**
 * MODEL: DAILY WORK REPORT (DailyReport.js)
 * One report per staff member per day (IST). Submitting again the same day updates it.
 */
import mongoose from 'mongoose';

const dailyReportSchema = new mongoose.Schema({
  adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
  name: { type: String, default: '' },
  email: { type: String, default: '' },
  roleName: { type: String, default: '' },
  branchCode: { type: String, default: '', uppercase: true },
  day: { type: String, required: true },            // YYYY-MM-DD (IST)
  workDone: { type: String, required: true },       // what I did today
  issues: { type: String, default: '' },            // problems / help needed
  tomorrowPlan: { type: String, default: '' },
  hoursWorked: { type: Number, default: null },
  submittedAt: { type: Date, default: Date.now },
  editCount: { type: Number, default: 0 },
  // Master Admin has read it
  seenAt: { type: Date, default: null },
  seenByName: { type: String, default: '' }
}, { timestamps: true });

dailyReportSchema.index({ adminId: 1, day: 1 }, { unique: true });
dailyReportSchema.index({ day: -1, branchCode: 1 });

export const DailyReport = mongoose.models.DailyReport || mongoose.model('DailyReport', dailyReportSchema);
