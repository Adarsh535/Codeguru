/**
 * SALARY → EXPENSES
 * Every salary payment and salary advance is also an Expense row (category
 * "Salary" / "Salary advance"), so the expense list, profit and reports include
 * staff pay. The row is keyed by the payroll receipt number (source + sourceRef),
 * so writing it twice never makes a duplicate; deleting the payment deletes it.
 * These rows are managed from the Salary screen only.
 */
import { Expense } from '../models/Academic.js';
import { Payslip, SalaryAdvance } from '../models/Payroll.js';
import { getDefaultBranchCode } from './studentIdService.js';
import { broadcastRealtimeEvent } from './realtimeService.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthName = (m) => (/^\d{4}-\d{2}$/.test(m || '') ? `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}` : m || '');
const atNoonIst = (date) => new Date(`${date}T12:00:00.000+05:30`);

const doc = ({ source, receiptNo, branchCode, amount, date, mode, note, byName }) => ({
  branchCode: (branchCode || getDefaultBranchCode()).toUpperCase(),
  category: source === 'advance' ? 'Salary advance' : 'Salary',
  amount,
  paidOn: atNoonIst(date),
  mode: mode || 'bank',
  note: note.slice(0, 300),
  addedByName: byName || '',
  source,
  sourceRef: receiptNo
});

/** Salary slip payment → expense (safe to call again) */
export const addSalaryExpense = async (slip, payment, { notify = true } = {}) => {
  await Expense.updateOne(
    { source: 'salary', sourceRef: payment.receiptNo },
    {
      $setOnInsert: doc({
        source: 'salary', receiptNo: payment.receiptNo, branchCode: slip.branchCode, amount: payment.amount,
        date: payment.date, mode: payment.mode, byName: payment.paidByName,
        note: `${slip.name || 'Staff'} · salary ${monthName(slip.month)} · ${payment.receiptNo}${payment.reference ? ` · ${payment.reference}` : ''}`
      })
    },
    { upsert: true }
  );
  if (notify) broadcastRealtimeEvent('finance_updated');
};

/** Salary advance → expense (safe to call again) */
export const addAdvanceExpense = async (adv, { notify = true } = {}) => {
  await Expense.updateOne(
    { source: 'advance', sourceRef: adv.receiptNo },
    {
      $setOnInsert: doc({
        source: 'advance', receiptNo: adv.receiptNo, branchCode: adv.branchCode, amount: adv.amount,
        date: adv.date, mode: adv.mode, byName: adv.givenByName,
        note: `${adv.name || 'Staff'} · advance · ${adv.receiptNo}${adv.reference ? ` · ${adv.reference}` : ''}`
      })
    },
    { upsert: true }
  );
  if (notify) broadcastRealtimeEvent('finance_updated');
};

export const removeSalaryExpense = async (source, receiptNo) => {
  const r = await Expense.deleteOne({ source, sourceRef: receiptNo });
  if (r.deletedCount) broadcastRealtimeEvent('finance_updated');
};

/** One-time fill for payments made before this link existed (idempotent) */
export const syncSalaryExpenses = async () => {
  let added = 0;
  const before = await Expense.countDocuments({ source: { $in: ['salary', 'advance'] } });
  const slips = await Payslip.find({ 'payments.0': { $exists: true } }).select('name month branchCode payments').lean();
  for (const s of slips) for (const p of s.payments) await addSalaryExpense(s, p, { notify: false });
  const advances = await SalaryAdvance.find({}).lean();
  for (const a of advances) await addAdvanceExpense(a, { notify: false });
  added = (await Expense.countDocuments({ source: { $in: ['salary', 'advance'] } })) - before;
  if (added > 0) console.log(`💼 Salary → expenses: added ${added} missing row(s)`);
  return added;
};
