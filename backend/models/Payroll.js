/**
 * MODEL: STAFF SALARY / PAYROLL (Payroll.js)                        module: payroll
 *   SalaryProfile → monthly salary of one staff member (+ history of changes)
 *   PayrollConfig → salary rules (paid leaves, late rule)
 *   Payslip       → one staff member's salary for one month: attendance, deductions, payments
 *   SalaryAdvance → advance given in between; recovered from later payslips
 * Money in whole rupees. Months are "YYYY-MM" (IST).
 */
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;
const opts = { timestamps: true };

export const PAY_MODES = ['cash', 'bank', 'upi', 'cheque'];
export const SLIP_STATUSES = ['draft', 'approved', 'partial', 'paid'];

const historySchema = new mongoose.Schema({
  monthlySalary: Number,
  allowance: Number,
  fixedDeduction: Number,
  effectiveFrom: String,
  changedByName: String,
  at: { type: Date, default: Date.now }
}, { _id: false });

const salaryProfileSchema = new mongoose.Schema({
  adminId: { type: ObjectId, ref: 'Admin', required: true, unique: true },
  monthlySalary: { type: Number, default: 0, min: 0 },
  allowance: { type: Number, default: 0, min: 0 },          // fixed monthly allowance (travel, phone…)
  fixedDeduction: { type: Number, default: 0, min: 0 },     // PF / TDS / other fixed cut
  fixedDeductionLabel: { type: String, default: 'PF / TDS' },
  paidLeavesPerMonth: { type: Number, default: 1, min: 0, max: 10 },
  effectiveFrom: { type: String, default: '' },             // YYYY-MM
  joinedOn: { type: String, default: '' },                  // YYYY-MM-DD; days before it are not paid ('' = account created date)
  payMode: { type: String, enum: PAY_MODES, default: 'bank' },
  payNote: { type: String, default: '' },                   // e.g. "UPI: name@bank" (no account numbers)
  history: { type: [historySchema], default: [] },
  updatedByName: { type: String, default: '' }
}, opts);

export const SalaryProfile = mongoose.models.SalaryProfile || mongoose.model('SalaryProfile', salaryProfileSchema);

const payrollConfigSchema = new mongoose.Schema({
  key: { type: String, default: 'default', unique: true },
  lateCount: { type: Number, default: 3, min: 0, max: 31 },       // every N late marks…
  lateDeductDays: { type: Number, default: 0.5, min: 0, max: 1 },  // …cut this many days (0 = off)
  payDay: { type: Number, default: 7, min: 1, max: 28 },           // salary usually paid by this date
  updatedByName: { type: String, default: '' }
}, opts);

export const PayrollConfig = mongoose.models.PayrollConfig || mongoose.model('PayrollConfig', payrollConfigSchema);

const paymentSchema = new mongoose.Schema({
  receiptNo: { type: String, required: true },
  amount: { type: Number, required: true, min: 1 },
  date: { type: String, required: true },     // YYYY-MM-DD
  mode: { type: String, enum: PAY_MODES, default: 'bank' },
  reference: { type: String, default: '' },   // UTR / cheque no.
  note: { type: String, default: '' },
  paidByName: { type: String, default: '' },
  at: { type: Date, default: Date.now }
});

const payslipSchema = new mongoose.Schema({
  adminId: { type: ObjectId, ref: 'Admin', required: true },
  month: { type: String, required: true },     // YYYY-MM
  slipNo: { type: String, default: '' },
  name: { type: String, default: '' },
  email: { type: String, default: '' },
  roleName: { type: String, default: '' },
  branchCode: { type: String, default: '', uppercase: true },

  // salary on the day it was calculated
  monthlySalary: { type: Number, default: 0 },
  allowance: { type: Number, default: 0 },
  gross: { type: Number, default: 0 },

  // attendance
  daysInMonth: { type: Number, default: 0 },
  workingDays: { type: Number, default: 0 },
  offDays: { type: Number, default: 0 },
  counts: {
    present: { type: Number, default: 0 },
    late: { type: Number, default: 0 },
    half_day: { type: Number, default: 0 },
    leave: { type: Number, default: 0 },
    absent: { type: Number, default: 0 },
    notJoined: { type: Number, default: 0 },
    untracked: { type: Number, default: 0 },   // before attendance started: counted as paid
    upcoming: { type: Number, default: 0 }     // month not finished yet: counted as paid
  },
  paidLeaves: { type: Number, default: 0 },
  paidLeaveUsed: { type: Number, default: 0 },
  latePenaltyDays: { type: Number, default: 0 },
  lopDays: { type: Number, default: 0 },       // loss-of-pay days
  perDay: { type: Number, default: 0 },
  attendanceDeduction: { type: Number, default: 0 },

  fixedDeduction: { type: Number, default: 0 },
  fixedDeductionLabel: { type: String, default: '' },

  // admin adjustments
  bonus: { type: Number, default: 0 },
  bonusNote: { type: String, default: '' },
  advanceRecovery: { type: Number, default: 0 },
  otherDeduction: { type: Number, default: 0 },
  otherNote: { type: String, default: '' },

  net: { type: Number, default: 0 },
  paidAmount: { type: Number, default: 0 },
  status: { type: String, enum: SLIP_STATUSES, default: 'draft' },
  payments: { type: [paymentSchema], default: [] },

  monthComplete: { type: Boolean, default: true },
  calculatedAt: { type: Date, default: null },
  generatedByName: { type: String, default: '' },
  approvedByName: { type: String, default: '' },
  approvedAt: { type: Date, default: null },

  // staff question about the slip
  query: {
    text: { type: String, default: '' },
    at: { type: Date, default: null },
    reply: { type: String, default: '' },
    repliedByName: { type: String, default: '' },
    repliedAt: { type: Date, default: null },
    open: { type: Boolean, default: false }
  }
}, opts);
payslipSchema.index({ adminId: 1, month: 1 }, { unique: true });
payslipSchema.index({ month: 1, branchCode: 1 });

export const Payslip = mongoose.models.Payslip || mongoose.model('Payslip', payslipSchema);

const salaryAdvanceSchema = new mongoose.Schema({
  adminId: { type: ObjectId, ref: 'Admin', required: true },
  name: { type: String, default: '' },
  branchCode: { type: String, default: '', uppercase: true },
  receiptNo: { type: String, required: true },
  amount: { type: Number, required: true, min: 1 },
  date: { type: String, required: true },
  mode: { type: String, enum: PAY_MODES, default: 'cash' },
  reference: { type: String, default: '' },
  note: { type: String, default: '' },
  givenByName: { type: String, default: '' }
}, opts);
salaryAdvanceSchema.index({ adminId: 1, date: -1 });

export const SalaryAdvance = mongoose.models.SalaryAdvance || mongoose.model('SalaryAdvance', salaryAdvanceSchema);
