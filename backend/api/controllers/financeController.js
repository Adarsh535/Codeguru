/**
 * ============================================================================
 * CONTROLLER: FEES & FINANCE (financeController.js)
 * ============================================================================
 * Module `finance` from the portal plan:
 *   - fee dues per approved admission (paid, balance, next installment, overdue)
 *   - collecting a fee → numbered receipt from the branch bill series,
 *     GST split (18% inclusive) when the branch has a GST number
 *   - cancelling a receipt (with reason)
 *   - GST tax invoices + monthly GST report
 *   - branch expenses
 *   - income / expense summary
 *   - the student's own fee + receipts (/me)
 * Money is whole rupees; GST parts are rupees with 2 decimals that always add
 * up exactly to the amount received. Every query is limited to the branches
 * the staff member can reach.
 */

import { Admission, Payment, Expense } from '../../models/Academic.js';
import { Enrollment } from '../../models/Enrollment.js';
import { Student } from '../../models/Student.js';
import { Settings } from '../../models/Settings.js';
import { isRazorpayConfigured, razorpayPublicKey, createOrder, verifyPaymentSignature, fetchPayment, fetchOrder } from '../../services/razorpayService.js';
import { recordAuditLog } from '../../services/auditService.js';
import { sendFeeReceiptEmail } from '../../services/emailService.js';
import { broadcastRealtimeEvent } from '../../services/realtimeService.js';
import {
  isId, fail, istToday, isDateKey, nextSeq, pad, toRupees, pickBranch,
  scope, canSeeBranch, getBranch, staffName, searchRegex, pageParams
} from '../../services/opsHelpers.js';
import { cleanText } from '../../utils/sanitizeInput.js';

const MODES = ['cash', 'upi', 'bank', 'card', 'cheque'];
const GST_RATE = 18;
const IST_MS = 5.5 * 3600 * 1000;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

/** YYYY-MM-DD of a date in India */
const istKey = (d) => (d ? new Date(new Date(d).getTime() + IST_MS).toISOString().slice(0, 10) : '');
/** Start of an IST day as a Date */
const istStart = (key) => new Date(`${key}T00:00:00.000+05:30`);
/** Start of the IST day after `key` */
const istNextDay = (key) => new Date(istStart(key).getTime() + 24 * 3600 * 1000);
const monthStartKey = (key = istToday()) => `${key.slice(0, 7)}-01`;

const round2 = (n) => Math.round(n * 100) / 100;
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const allBranches = (req) => Boolean(req.access?.isOwner || req.access?.branchScope === 'all');

/** The one global late-fee rule (System Settings → Fees). Missing doc = off. */
const getLateFeeConfig = async () => {
  const s = await Settings.findOne().select('lateFee').lean();
  return s?.lateFee || { enabled: false, graceDays: 0, mode: 'flat', amount: 0, maxPerInstallment: 0 };
};

/** from/to (YYYY-MM-DD, IST) → { $gte, $lt } on a date field, or null */
const dateRange = (from, to) => {
  const r = {};
  if (isDateKey(from)) r.$gte = istStart(from);
  if (isDateKey(to)) r.$lt = istNextDay(to);
  return Object.keys(r).length ? r : null;
};

/** Branch-scoped base filter plus an optional ?branch= the caller can reach */
const branchScoped = (req, requested) => {
  const filter = { ...scope(req) };
  const code = String(requested || '').toUpperCase().trim();
  if (code) {
    if (!canSeeBranch(req, code)) return { ...filter, branchCode: '__none__' };
    filter.branchCode = code;
  }
  return filter;
};

/**
 * GST split of a GST-inclusive amount (rupees). Works in paise so that
 * taxable + cgst + sgst === amount exactly.
 */
export const gstSplit = (amount, rate) => {
  const totalP = Math.round(Number(amount || 0) * 100);
  if (!rate) return { gstRate: 0, taxableAmount: totalP / 100, cgst: 0, sgst: 0 };
  const taxableP = Math.round(totalP / (1 + rate / 100));
  const taxP = totalP - taxableP;
  const cgstP = Math.round(taxP / 2);
  const sgstP = taxP - cgstP;
  return { gstRate: rate, taxableAmount: taxableP / 100, cgst: cgstP / 100, sgst: sgstP / 100 };
};

// ---------------------------------------------------------------------------
// Amount in words (Indian system: thousand, lakh, crore)
// ---------------------------------------------------------------------------
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

const twoDigits = (n) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`);
const threeDigits = (n) => {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} Hundred` : '', r ? twoDigits(r) : ''].filter(Boolean).join(' ');
};
const integerWords = (num) => {
  let n = Math.floor(num);
  if (n === 0) return 'Zero';
  const parts = [];
  const crore = Math.floor(n / 10000000); n %= 10000000;
  const lakh = Math.floor(n / 100000); n %= 100000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  if (crore) parts.push(`${integerWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (n) parts.push(threeDigits(n));
  return parts.join(' ');
};

/** 12500 → "Rupees Twelve Thousand Five Hundred Only" */
export const amountInWords = (amount) => {
  const totalP = Math.round(Math.abs(Number(amount || 0)) * 100);
  const rupees = Math.floor(totalP / 100);
  const paise = totalP % 100;
  let out = `Rupees ${integerWords(rupees)}`;
  if (paise) out += ` and ${twoDigits(paise)} Paise`;
  return `${out} Only`;
};

// ---------------------------------------------------------------------------
// Fee math for one admission
// ---------------------------------------------------------------------------

/**
 * @param admission lean Admission
 * @param paid      sum of valid payments for it
 * @param today     YYYY-MM-DD (IST)
 * @param lateFee   { enabled, graceDays, mode, amount, maxPerInstallment } — see getLateFeeConfig()
 */
export const feeState = (admission, paid, today = istToday(), lateFee = null) => {
  const fee = admission.isFree ? 0 : Number(admission.feeFinal || 0);
  const principalBalance = Math.max(0, fee - paid);
  const installments = [...(admission.installments || [])]
    .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate) || a.no - b.no);
  let cumulative = 0;
  let dueTillToday = 0;
  let next = null;
  const plan = installments.map((i) => {
    const before = cumulative;
    cumulative += Number(i.amount || 0);
    const dueKey = istKey(i.dueDate);
    if (dueKey <= today) dueTillToday = cumulative;
    const covered = Math.max(0, Math.min(Number(i.amount || 0), paid - before));
    const remaining = Number(i.amount || 0) - covered;
    if (!next && remaining > 0) next = { no: i.no, dueDate: i.dueDate, amount: remaining };
    const daysOverdue = dueKey < today ? Math.round((istStart(today) - istStart(dueKey)) / 86400000) : 0;
    return {
      no: i.no,
      dueDate: i.dueDate,
      amount: Number(i.amount || 0),
      paid: covered,
      remaining,
      status: remaining <= 0 ? 'paid' : (dueKey < today ? 'overdue' : (dueKey === today ? 'due' : 'upcoming')),
      daysOverdue
    };
  });
  // Plan shorter than the fee (or no plan): the rest is the "next" amount, without a date
  if (!next && principalBalance > 0) next = { no: null, dueDate: null, amount: principalBalance };

  // Late fee: a flat charge, or a % of what's still owed, per installment overdue past the grace period
  let lateFeeAmount = 0;
  if (!admission.isFree && lateFee?.enabled) {
    const grace = Number(lateFee.graceDays || 0);
    const rate = Number(lateFee.amount || 0);
    const cap = Number(lateFee.maxPerInstallment || 0);
    for (const inst of plan) {
      if (inst.remaining <= 0 || inst.daysOverdue <= grace) continue;
      let f = lateFee.mode === 'percent' ? (inst.remaining * rate) / 100 : rate;
      if (cap > 0) f = Math.min(f, cap);
      lateFeeAmount += Math.max(0, f);
    }
    lateFeeAmount = Math.round(lateFeeAmount);
  }

  const balance = principalBalance + lateFeeAmount;
  const overdueCore = admission.isFree ? 0 : Math.min(principalBalance, Math.max(0, dueTillToday - paid));
  const overdue = overdueCore + lateFeeAmount;
  return {
    fee,
    paid,
    balance,
    overdue,
    lateFee: lateFeeAmount,
    nextDueDate: admission.isFree || principalBalance <= 0 ? null : next?.dueDate || null,
    nextDueAmount: admission.isFree || principalBalance <= 0 ? 0 : Math.min(principalBalance, next?.amount || 0),
    installments: plan
  };
};

/** Map admissionId → sum of valid payments */
const paidByAdmission = async (admissionIds) => {
  if (!admissionIds.length) return new Map();
  const rows = await Payment.aggregate([
    { $match: { admissionId: { $in: admissionIds }, status: 'valid' } },
    { $group: { _id: '$admissionId', paid: { $sum: '$amount' }, last: { $max: '$paidOn' } } }
  ]);
  return new Map(rows.map((r) => [String(r._id), r]));
};

const duesRow = (a, paidMap, today, lateFee) => {
  const p = paidMap.get(String(a._id));
  const st = feeState(a, p?.paid || 0, today, lateFee);
  return {
    admissionId: a._id,
    admissionNo: a.admissionNo,
    studentRef: a.studentRef,
    studentId: a.studentId,
    studentName: a.studentName,
    phone: a.phone,
    branchCode: a.branchCode,
    courseName: a.courseName,
    isFree: Boolean(a.isFree),
    approvedAt: a.approvedAt,
    lastPaidOn: p?.last || null,
    ...st
  };
};

/** All approved admissions in reach with their fee state */
export const loadDues = async (req, { branch, q } = {}) => {
  const filter = { ...branchScoped(req, branch), status: 'approved' };
  if (q) {
    const rx = searchRegex(q);
    filter.$or = [{ studentName: rx }, { studentId: rx }, { phone: rx }, { admissionNo: rx }, { courseName: rx }];
  }
  const admissions = await Admission.find(filter).sort({ approvedAt: -1, createdAt: -1 }).lean();
  const paidMap = await paidByAdmission(admissions.map((a) => a._id));
  const today = istToday();
  const lateFee = await getLateFeeConfig();
  return admissions.map((a) => duesRow(a, paidMap, today, lateFee));
};

/** Keep the student's "My Batch" record (Enrollment) in step with real payments */
export const syncEnrollment = async (admission) => {
  try {
    if (!admission?.enrollmentId) return;
    const enrollment = await Enrollment.findOne({ enrollmentId: admission.enrollmentId });
    if (!enrollment) return;
    const paidMap = await paidByAdmission([admission._id]);
    const paid = paidMap.get(String(admission._id))?.paid || 0;
    const lateFee = await getLateFeeConfig();
    const st = feeState(admission, paid, istToday(), lateFee);
    enrollment.fee = inr(st.fee);
    enrollment.feeInPaise = st.fee * 100;
    enrollment.paidAmount = inr(st.paid);
    enrollment.paidAmountInPaise = st.paid * 100;
    enrollment.pendingAmount = inr(st.balance);
    enrollment.pendingAmountInPaise = st.balance * 100;
    enrollment.feeStatus = st.balance <= 0 ? 'Paid' : (st.paid > 0 ? 'Installment Pending' : 'Pending');
    const last = await Payment.findOne({ admissionId: admission._id, status: 'valid' }).sort({ paidOn: -1, createdAt: -1 }).lean();
    if (last) {
      enrollment.paymentMethod = last.mode.toUpperCase();
      enrollment.transactionId = last.receiptNo;
    }
    await enrollment.save();
  } catch (error) {
    console.error('[finance syncEnrollment Error]:', error.message);
  }
};

const branchView = (b, code) => ({
  code: b?.code || code || '',
  title: b?.title || code || 'Code Guru',
  address: [b?.address, b?.city].filter(Boolean).join(', '),
  phone: b?.phone || '',
  email: b?.email || '',
  gstNo: b?.gstNo || ''
});

// ---------------------------------------------------------------------------
// DUES
// ---------------------------------------------------------------------------

/** GET /api/finance/dues?q&branch&onlyDue=1&overdue=1&page&limit */
export const listDues = async (req, res) => {
  try {
    const { page, limit, skip } = pageParams(req, 50);
    let rows = await loadDues(req, { branch: req.query.branch, q: req.query.q });
    const onlyDue = ['1', 'true'].includes(String(req.query.onlyDue));
    const onlyOverdue = ['1', 'true'].includes(String(req.query.overdue));
    if (onlyDue) rows = rows.filter((r) => r.balance > 0);
    if (onlyOverdue) rows = rows.filter((r) => r.overdue > 0);
    // Overdue first, then nearest due date
    rows.sort((a, b) => (b.overdue > 0) - (a.overdue > 0)
      || (a.nextDueDate ? new Date(a.nextDueDate) : Infinity) - (b.nextDueDate ? new Date(b.nextDueDate) : Infinity));
    const totals = rows.reduce((t, r) => ({
      fee: t.fee + r.fee,
      paid: t.paid + r.paid,
      balance: t.balance + r.balance,
      overdue: t.overdue + r.overdue,
      overdueCount: t.overdueCount + (r.overdue > 0 ? 1 : 0)
    }), { fee: 0, paid: 0, balance: 0, overdue: 0, overdueCount: 0 });
    return res.json({ success: true, data: rows.slice(skip, skip + limit), total: rows.length, page, limit, totals });
  } catch (error) {
    console.error('[listDues Error]:', error.message);
    return fail(res, 500, 'Could not load fee dues.');
  }
};

/** GET /api/finance/student/:studentRef */
export const studentFinance = async (req, res) => {
  try {
    const { studentRef } = req.params;
    if (!isId(studentRef)) return fail(res, 400, 'Invalid student.');
    const student = await Student.findById(studentRef).select('studentId name phone branchCode').lean();
    const admissions = await Admission.find({ ...scope(req), studentRef, status: { $in: ['approved', 'completed'] } })
      .sort({ createdAt: -1 }).lean();
    if (!admissions.length && (!student || !canSeeBranch(req, student.branchCode))) {
      return fail(res, 404, 'Student not found in your branch.');
    }
    const paidMap = await paidByAdmission(admissions.map((a) => a._id));
    const today = istToday();
    const lateFee = await getLateFeeConfig();
    const rows = admissions.map((a) => ({ ...duesRow(a, paidMap, today, lateFee), status: a.status }));
    const payments = await Payment.find({ ...scope(req), studentRef }).sort({ paidOn: -1, createdAt: -1 }).lean();
    return res.json({
      success: true,
      student: student || null,
      admissions: rows,
      payments,
      totals: {
        fee: rows.reduce((s, r) => s + r.fee, 0),
        paid: rows.reduce((s, r) => s + r.paid, 0),
        balance: rows.reduce((s, r) => s + r.balance, 0),
        overdue: rows.reduce((s, r) => s + r.overdue, 0)
      }
    });
  } catch (error) {
    console.error('[studentFinance Error]:', error.message);
    return fail(res, 500, 'Could not load student fees.');
  }
};

// ---------------------------------------------------------------------------
// PAYMENTS
// ---------------------------------------------------------------------------

/** POST /api/finance/payments { admissionId, amount, mode, reference, paidOn, note } */
export const createPayment = async (req, res) => {
  try {
    const body = req.body || {};
    if (!isId(body.admissionId)) return fail(res, 400, 'Select the admission to collect the fee for.');
    const admission = await Admission.findById(body.admissionId).lean();
    if (!admission || !canSeeBranch(req, admission.branchCode)) return fail(res, 404, 'Admission not found in your branch.');
    if (admission.status !== 'approved') return fail(res, 400, 'Fee can be collected only for an approved admission.');
    if (admission.isFree) return fail(res, 400, 'This is a free / scholarship admission. No fee is due.');

    const rawAmount = Number(String(body.amount ?? '').replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(rawAmount) || rawAmount < 1) return fail(res, 400, 'Enter the amount received (₹1 or more).');
    if (!Number.isInteger(rawAmount)) return fail(res, 400, 'Amount must be in whole rupees.');
    const amount = toRupees(rawAmount);

    const mode = String(body.mode || 'cash').toLowerCase();
    if (!MODES.includes(mode)) return fail(res, 400, 'Choose a valid payment mode.');
    const reference = cleanText(String(body.reference || '')).slice(0, 80);
    if (mode === 'cheque' && !reference) return fail(res, 400, 'Enter the cheque number.');
    const note = cleanText(String(body.note || '')).slice(0, 300);

    let paidOn = new Date();
    if (body.paidOn) {
      const key = String(body.paidOn).slice(0, 10);
      if (!isDateKey(key)) return fail(res, 400, 'Invalid payment date.');
      if (key > istToday()) return fail(res, 400, 'Payment date cannot be in the future.');
      paidOn = key === istToday() ? new Date() : new Date(istStart(key).getTime() + 12 * 3600 * 1000);
    }

    const paidMap = await paidByAdmission([admission._id]);
    const lateFee = await getLateFeeConfig();
    const st = feeState(admission, paidMap.get(String(admission._id))?.paid || 0, istToday(), lateFee);
    if (st.balance <= 0) return fail(res, 400, 'Fee is already fully paid.');
    if (amount > st.balance) {
      return fail(res, 400, `Amount is more than the balance due (${inr(st.balance)}).`, { balance: st.balance });
    }

    const branch = await getBranch(admission.branchCode);
    const code = branch?.code || admission.branchCode;
    const series = branch?.billSeries || `${code}/RCP/`;
    const seq = await nextSeq(`receipt:${code}`);
    const receiptNo = `${series}${pad(seq, 5)}`;
    const gstNo = branch?.gstNo || '';
    const split = gstSplit(amount, gstNo ? GST_RATE : 0);

    const payment = await Payment.create({
      receiptNo,
      branchCode: admission.branchCode,
      studentRef: admission.studentRef,
      studentId: admission.studentId,
      studentName: admission.studentName,
      admissionId: admission._id,
      courseName: admission.courseName,
      amount,
      mode,
      reference,
      paidOn,
      ...split,
      gstNo,
      note,
      status: 'valid',
      collectedBy: req.admin?._id || null,
      collectedByName: staffName(req)
    });

    await syncEnrollment(admission);
    await recordAuditLog({
      action: 'PAYMENT_CREATE',
      admin: req.admin,
      targetType: 'Payment',
      targetId: payment._id,
      details: { receiptNo, admissionNo: admission.admissionNo, studentId: admission.studentId, amount, mode, branchCode: admission.branchCode },
      req
    });
    broadcastRealtimeEvent('finance_updated');

    // Fee receipt by email, fire-and-forget (never blocks this response, never repeats for this receipt)
    Student.findById(admission.studentRef).select('name email phone studentId').lean()
      .then((student) => sendFeeReceiptEmail({ payment, student, admission, by: req.admin }))
      .catch((e) => console.error('[fee receipt email Error]:', e.message));

    return res.status(201).json({
      success: true,
      message: `Fee of ${inr(amount)} received. Receipt ${receiptNo}.`,
      data: payment,
      balance: st.balance - amount
    });
  } catch (error) {
    console.error('[createPayment Error]:', error.message);
    return fail(res, 500, 'Could not save the payment.');
  }
};

const REFUND_MODES = ['cash', 'upi', 'bank', 'card', 'cheque'];

/** POST /api/finance/payments/:id/cancel { reason, refunded, refundMode, refundReference, refundAmount } */
export const cancelPayment = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 400, 'Invalid receipt.');
    const reason = cleanText(String(req.body?.reason || '')).slice(0, 300);
    if (reason.length < 3) return fail(res, 400, 'Write why this receipt is being cancelled.');
    const payment = await Payment.findById(req.params.id);
    if (!payment || !canSeeBranch(req, payment.branchCode)) return fail(res, 404, 'Receipt not found in your branch.');
    if (payment.status === 'cancelled') return fail(res, 400, 'This receipt is already cancelled.');

    const refunded = Boolean(req.body?.refunded);
    let refundMode = '';
    let refundAmount = 0;
    let refundReference = '';
    if (refunded) {
      refundMode = String(req.body?.refundMode || '').toLowerCase();
      if (!REFUND_MODES.includes(refundMode)) return fail(res, 400, 'Choose how the refund was paid back.');
      refundAmount = toRupees(Number(String(req.body?.refundAmount ?? payment.amount).replace(/[^0-9.]/g, '')));
      if (!Number.isFinite(refundAmount) || refundAmount < 1) return fail(res, 400, 'Enter the amount refunded (₹1 or more).');
      if (refundAmount > payment.amount) return fail(res, 400, `Refund cannot exceed the receipt amount (${inr(payment.amount)}).`);
      refundReference = cleanText(String(req.body?.refundReference || '')).slice(0, 80);
      if (refundMode === 'cheque' && !refundReference) return fail(res, 400, 'Enter the cheque number.');
    }

    payment.status = 'cancelled';
    payment.cancelReason = reason;
    payment.refunded = refunded;
    if (refunded) {
      payment.refundAmount = refundAmount;
      payment.refundMode = refundMode;
      payment.refundReference = refundReference;
      payment.refundedAt = new Date();
      payment.refundedBy = req.admin?._id || null;
      payment.refundedByName = staffName(req);
    }
    await payment.save();
    if (payment.admissionId) {
      const admission = await Admission.findById(payment.admissionId).lean();
      if (admission) await syncEnrollment(admission);
    }
    await recordAuditLog({
      action: 'PAYMENT_CANCEL',
      admin: req.admin,
      targetType: 'Payment',
      targetId: payment._id,
      details: {
        receiptNo: payment.receiptNo, amount: payment.amount, reason, branchCode: payment.branchCode,
        refunded, ...(refunded ? { refundAmount, refundMode, refundReference } : {})
      },
      req
    });
    broadcastRealtimeEvent('finance_updated');
    return res.json({ success: true, message: `Receipt ${payment.receiptNo} cancelled${refunded ? ` and ${inr(refundAmount)} refund recorded` : ''}.`, data: payment });
  } catch (error) {
    console.error('[cancelPayment Error]:', error.message);
    return fail(res, 500, 'Could not cancel the receipt.');
  }
};

/** GET /api/finance/payments?from&to&mode&q&branch&status&gst=1&page&limit */
export const listPayments = async (req, res) => {
  try {
    const { page, limit, skip } = pageParams(req, 50);
    const filter = branchScoped(req, req.query.branch);
    const range = dateRange(req.query.from, req.query.to);
    if (range) filter.paidOn = range;
    if (MODES.includes(req.query.mode)) filter.mode = req.query.mode;
    if (['valid', 'cancelled'].includes(req.query.status)) filter.status = req.query.status;
    if (['1', 'true'].includes(String(req.query.gst))) filter.gstRate = { $gt: 0 };
    if (req.query.q) {
      const rx = searchRegex(req.query.q);
      filter.$or = [{ receiptNo: rx }, { studentName: rx }, { studentId: rx }, { courseName: rx }, { reference: rx }];
    }
    const [data, total, sums] = await Promise.all([
      Payment.find(filter).sort({ paidOn: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      Payment.countDocuments(filter),
      Payment.aggregate([
        { $match: { ...filter, status: 'valid' } },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            amount: { $sum: '$amount' },
            taxable: { $sum: '$taxableAmount' },
            cgst: { $sum: '$cgst' },
            sgst: { $sum: '$sgst' }
          }
        }
      ])
    ]);
    const s = sums[0] || {};
    return res.json({
      success: true,
      data,
      total,
      page,
      limit,
      totals: {
        count: s.count || 0,
        amount: s.amount || 0,
        taxable: round2(s.taxable || 0),
        cgst: round2(s.cgst || 0),
        sgst: round2(s.sgst || 0)
      }
    });
  } catch (error) {
    console.error('[listPayments Error]:', error.message);
    return fail(res, 500, 'Could not load payments.');
  }
};

const buildReceipt = async (payment) => {
  const [branch, admission, student] = await Promise.all([
    getBranch(payment.branchCode),
    payment.admissionId ? Admission.findById(payment.admissionId).lean() : null,
    Student.findById(payment.studentRef).select('studentId name legalName phone email address city state').lean()
  ]);
  let fee = null;
  if (admission) {
    // Paid up to and including this receipt (valid receipts only)
    const rows = await Payment.find({ admissionId: admission._id, status: 'valid' }).select('amount paidOn createdAt').lean();
    const at = new Date(payment.createdAt).getTime();
    const paidTillThis = rows.filter((r) => new Date(r.createdAt).getTime() <= at).reduce((s, r) => s + r.amount, 0);
    const paidTotal = rows.reduce((s, r) => s + r.amount, 0);
    const st = feeState(admission, paidTotal);
    fee = {
      admissionNo: admission.admissionNo,
      fee: st.fee,
      paidTillThis,
      balanceAfterThis: Math.max(0, st.fee - paidTillThis),
      paidTotal,
      balanceNow: st.balance,
      nextDueDate: st.nextDueDate,
      nextDueAmount: st.nextDueAmount
    };
  }
  return {
    payment,
    isTaxInvoice: Number(payment.gstRate) > 0,
    branch: { ...branchView(branch, payment.branchCode), gstNo: payment.gstNo || '' },
    student: {
      studentId: payment.studentId || student?.studentId || '',
      name: student?.legalName || payment.studentName || student?.name || '',
      phone: student?.phone || admission?.phone || '',
      email: student?.email || '',
      address: [student?.address, student?.city, student?.state].filter(Boolean).join(', ')
    },
    course: payment.courseName,
    fee,
    amount: payment.amount,
    gst: {
      rate: payment.gstRate,
      taxable: payment.taxableAmount,
      cgstRate: payment.gstRate / 2,
      cgst: payment.cgst,
      sgstRate: payment.gstRate / 2,
      sgst: payment.sgst,
      sac: '999293' // education / training support services
    },
    amountInWords: amountInWords(payment.amount)
  };
};

/** GET /api/finance/payments/:id/receipt */
export const getReceipt = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 400, 'Invalid receipt.');
    const payment = await Payment.findById(req.params.id).lean();
    if (!payment || !canSeeBranch(req, payment.branchCode)) return fail(res, 404, 'Receipt not found in your branch.');
    return res.json({ success: true, data: await buildReceipt(payment) });
  } catch (error) {
    console.error('[getReceipt Error]:', error.message);
    return fail(res, 500, 'Could not load the receipt.');
  }
};

/** GET /api/finance/gst-report?from&to&branch → month-wise taxable / CGST / SGST */
export const gstReport = async (req, res) => {
  try {
    const filter = { ...branchScoped(req, req.query.branch), status: 'valid', gstRate: { $gt: 0 } };
    const range = dateRange(req.query.from, req.query.to);
    if (range) filter.paidOn = range;
    const rows = await Payment.aggregate([
      { $match: filter },
      {
        $group: {
          _id: {
            month: { $dateToString: { format: '%Y-%m', date: '$paidOn', timezone: '+05:30' } },
            branchCode: '$branchCode',
            gstNo: '$gstNo'
          },
          count: { $sum: 1 },
          amount: { $sum: '$amount' },
          taxable: { $sum: '$taxableAmount' },
          cgst: { $sum: '$cgst' },
          sgst: { $sum: '$sgst' }
        }
      },
      { $sort: { '_id.month': -1, '_id.branchCode': 1 } }
    ]);
    const data = rows.map((r) => ({
      month: r._id.month,
      branchCode: r._id.branchCode,
      gstNo: r._id.gstNo,
      count: r.count,
      amount: r.amount,
      taxable: round2(r.taxable),
      cgst: round2(r.cgst),
      sgst: round2(r.sgst)
    }));
    return res.json({ success: true, data });
  } catch (error) {
    console.error('[gstReport Error]:', error.message);
    return fail(res, 500, 'Could not load the GST report.');
  }
};

// ---------------------------------------------------------------------------
// EXPENSES
// ---------------------------------------------------------------------------

/** GET /api/finance/expenses?from&to&category&branch&q&page&limit */
export const listExpenses = async (req, res) => {
  try {
    const { page, limit, skip } = pageParams(req, 50);
    const filter = branchScoped(req, req.query.branch);
    const range = dateRange(req.query.from, req.query.to);
    if (range) filter.paidOn = range;
    if (req.query.category) filter.category = searchRegex(req.query.category);
    if (req.query.q) {
      const rx = searchRegex(req.query.q);
      filter.$or = [{ category: rx }, { note: rx }, { addedByName: rx }];
    }
    const [data, total, byCategory] = await Promise.all([
      Expense.find(filter).sort({ paidOn: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      Expense.countDocuments(filter),
      Expense.aggregate([
        { $match: filter },
        { $group: { _id: '$category', amount: { $sum: '$amount' }, count: { $sum: 1 } } },
        { $sort: { amount: -1 } }
      ])
    ]);
    return res.json({
      success: true,
      data,
      total,
      page,
      limit,
      totals: {
        amount: byCategory.reduce((s, r) => s + r.amount, 0),
        byCategory: byCategory.map((r) => ({ category: r._id, amount: r.amount, count: r.count }))
      }
    });
  } catch (error) {
    console.error('[listExpenses Error]:', error.message);
    return fail(res, 500, 'Could not load expenses.');
  }
};

/** POST /api/finance/expenses { category, amount, paidOn, mode, note, billUrl, branchCode } */
export const createExpense = async (req, res) => {
  try {
    const body = req.body || {};
    const branchCode = pickBranch(req, body.branchCode);
    if (!branchCode) return fail(res, 400, 'Your account is not linked to a branch.');
    if (!canSeeBranch(req, branchCode)) return fail(res, 403, 'You cannot add expenses for this branch.');
    if (!(await getBranch(branchCode))) return fail(res, 400, `Branch ${branchCode} does not exist.`);
    const category = cleanText(String(body.category || '')).slice(0, 60);
    if (category.length < 2) return fail(res, 400, 'Choose an expense category.');
    const rawAmount = Number(String(body.amount ?? '').replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(rawAmount) || rawAmount < 1) return fail(res, 400, 'Enter the expense amount (₹1 or more).');
    const amount = toRupees(rawAmount);
    const mode = String(body.mode || 'cash').toLowerCase();
    if (!MODES.includes(mode)) return fail(res, 400, 'Choose a valid payment mode.');
    let paidOn = new Date();
    if (body.paidOn) {
      const key = String(body.paidOn).slice(0, 10);
      if (!isDateKey(key)) return fail(res, 400, 'Invalid expense date.');
      if (key > istToday()) return fail(res, 400, 'Expense date cannot be in the future.');
      paidOn = key === istToday() ? new Date() : new Date(istStart(key).getTime() + 12 * 3600 * 1000);
    }
    const billUrl = String(body.billUrl || '').trim().slice(0, 500);
    if (billUrl && !/^(https?:\/\/|\/uploads\/)/i.test(billUrl)) return fail(res, 400, 'Bill link must be a web address.');
    const expense = await Expense.create({
      branchCode,
      category,
      amount,
      paidOn,
      mode,
      note: cleanText(String(body.note || '')).slice(0, 300),
      billUrl,
      addedBy: req.admin?._id || null,
      addedByName: staffName(req)
    });
    await recordAuditLog({
      action: 'EXPENSE_CREATE',
      admin: req.admin,
      targetType: 'Expense',
      targetId: expense._id,
      details: { branchCode, category, amount, mode },
      req
    });
    broadcastRealtimeEvent('finance_updated');
    return res.status(201).json({ success: true, message: 'Expense added.', data: expense });
  } catch (error) {
    console.error('[createExpense Error]:', error.message);
    return fail(res, 500, 'Could not save the expense.');
  }
};

/** DELETE /api/finance/expenses/:id */
export const deleteExpense = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 400, 'Invalid expense.');
    const expense = await Expense.findById(req.params.id).lean();
    if (!expense || !canSeeBranch(req, expense.branchCode)) return fail(res, 404, 'Expense not found in your branch.');
    if (expense.source === 'salary' || expense.source === 'advance') {
      return fail(res, 409, 'This is a salary payment. Delete it from the Salary screen so the salary slip stays correct.');
    }
    await Expense.deleteOne({ _id: expense._id });
    await recordAuditLog({
      action: 'EXPENSE_DELETE',
      admin: req.admin,
      targetType: 'Expense',
      targetId: expense._id,
      details: { branchCode: expense.branchCode, category: expense.category, amount: expense.amount, paidOn: expense.paidOn, note: expense.note },
      req
    });
    broadcastRealtimeEvent('finance_updated');
    return res.json({ success: true, message: 'Expense deleted.' });
  } catch (error) {
    console.error('[deleteExpense Error]:', error.message);
    return fail(res, 500, 'Could not delete the expense.');
  }
};

// ---------------------------------------------------------------------------
// SUMMARY
// ---------------------------------------------------------------------------

/** GET /api/finance/summary?from&to&branch (default: this month) */
export const financeSummary = async (req, res) => {
  try {
    const today = istToday();
    const from = isDateKey(req.query.from) ? req.query.from : monthStartKey(today);
    const to = isDateKey(req.query.to) ? req.query.to : today;
    const base = branchScoped(req, req.query.branch);
    const range = dateRange(from, to);
    const valid = { ...base, status: 'valid' };

    const sumOf = async (extra) => {
      const r = await Payment.aggregate([{ $match: { ...valid, ...extra } }, { $group: { _id: null, a: { $sum: '$amount' }, n: { $sum: 1 } } }]);
      return { amount: r[0]?.a || 0, count: r[0]?.n || 0 };
    };

    const [byMode, byCategory, todayC, monthC, dues, payBranch, expBranch] = await Promise.all([
      Payment.aggregate([
        { $match: { ...valid, paidOn: range } },
        { $group: { _id: '$mode', amount: { $sum: '$amount' }, count: { $sum: 1 }, cgst: { $sum: '$cgst' }, sgst: { $sum: '$sgst' } } },
        { $sort: { amount: -1 } }
      ]),
      Expense.aggregate([
        { $match: { ...base, paidOn: range } },
        { $group: { _id: '$category', amount: { $sum: '$amount' }, count: { $sum: 1 } } },
        { $sort: { amount: -1 } }
      ]),
      sumOf({ paidOn: dateRange(today, today) }),
      sumOf({ paidOn: dateRange(monthStartKey(today), today) }),
      loadDues(req, { branch: req.query.branch }),
      Payment.aggregate([{ $match: { ...valid, paidOn: range } }, { $group: { _id: '$branchCode', amount: { $sum: '$amount' } } }]),
      Expense.aggregate([{ $match: { ...base, paidOn: range } }, { $group: { _id: '$branchCode', amount: { $sum: '$amount' } } }])
    ]);

    const collected = byMode.reduce((s, r) => s + r.amount, 0);
    const expenses = byCategory.reduce((s, r) => s + r.amount, 0);
    const outstanding = dues.reduce((s, r) => s + r.balance, 0);
    const overdueRows = dues.filter((r) => r.overdue > 0);

    let branches = null;
    if (allBranches(req)) {
      const codes = new Set([...payBranch.map((r) => r._id), ...expBranch.map((r) => r._id), ...dues.map((r) => r.branchCode)]);
      branches = [...codes].filter((c) => c !== undefined && c !== null).sort().map((code) => {
        const d = dues.filter((r) => r.branchCode === code);
        const c = payBranch.find((r) => r._id === code)?.amount || 0;
        const e = expBranch.find((r) => r._id === code)?.amount || 0;
        return {
          branchCode: code,
          collected: c,
          expenses: e,
          net: c - e,
          outstanding: d.reduce((s, r) => s + r.balance, 0),
          overdue: d.reduce((s, r) => s + r.overdue, 0),
          overdueCount: d.filter((r) => r.overdue > 0).length
        };
      });
    }

    return res.json({
      success: true,
      data: {
        from,
        to,
        collected,
        collectedCount: byMode.reduce((s, r) => s + r.count, 0),
        byMode: byMode.map((r) => ({ mode: r._id, amount: r.amount, count: r.count })),
        gst: {
          cgst: round2(byMode.reduce((s, r) => s + r.cgst, 0)),
          sgst: round2(byMode.reduce((s, r) => s + r.sgst, 0))
        },
        expenses,
        byCategory: byCategory.map((r) => ({ category: r._id, amount: r.amount, count: r.count })),
        net: collected - expenses,
        todayCollected: todayC.amount,
        todayCount: todayC.count,
        monthCollected: monthC.amount,
        outstanding,
        overdueAmount: overdueRows.reduce((s, r) => s + r.overdue, 0),
        overdueCount: overdueRows.length,
        dueStudents: dues.filter((r) => r.balance > 0).length,
        branches
      }
    });
  } catch (error) {
    console.error('[financeSummary Error]:', error.message);
    return fail(res, 500, 'Could not load the finance summary.');
  }
};

// ---------------------------------------------------------------------------
// STUDENT (own fees)
// ---------------------------------------------------------------------------

/** GET /api/finance/me */
export const myFinance = async (req, res) => {
  try {
    const studentRef = req.student._id;
    const admissions = await Admission.find({ studentRef, status: { $in: ['approved', 'completed'] } })
      .sort({ createdAt: -1 }).lean();
    const paidMap = await paidByAdmission(admissions.map((a) => a._id));
    const today = istToday();
    const lateFee = await getLateFeeConfig();
    const courses = admissions.map((a) => {
      const st = feeState(a, paidMap.get(String(a._id))?.paid || 0, today, lateFee);
      return {
        admissionId: a._id,
        admissionNo: a.admissionNo,
        courseName: a.courseName,
        branchCode: a.branchCode,
        status: a.status,
        isFree: Boolean(a.isFree),
        ...st
      };
    });
    const receipts = await Payment.find({ studentRef, status: 'valid' })
      .select('receiptNo courseName amount mode paidOn gstRate taxableAmount cgst sgst admissionId')
      .sort({ paidOn: -1 }).lean();
    return res.json({
      success: true,
      data: {
        courses,
        receipts,
        totals: {
          fee: courses.reduce((s, c) => s + c.fee, 0),
          paid: courses.reduce((s, c) => s + c.paid, 0),
          balance: courses.reduce((s, c) => s + c.balance, 0),
          overdue: courses.reduce((s, c) => s + c.overdue, 0)
        }
      }
    });
  } catch (error) {
    console.error('[myFinance Error]:', error.message);
    return fail(res, 500, 'Could not load your fee details.');
  }
};

/** GET /api/finance/me/receipts/:id → printable receipt of the student's own payment */
export const myReceipt = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 400, 'Invalid receipt.');
    const payment = await Payment.findOne({ _id: req.params.id, studentRef: req.student._id, status: 'valid' }).lean();
    if (!payment) return fail(res, 404, 'Receipt not found.');
    const data = await buildReceipt(payment);
    delete data.payment.collectedBy;
    return res.json({ success: true, data });
  } catch (error) {
    console.error('[myReceipt Error]:', error.message);
    return fail(res, 500, 'Could not load the receipt.');
  }
};

// ---------------------------------------------------------------------------
// EXPORT
// ---------------------------------------------------------------------------

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csvRow = (cells) => cells.map(csvCell).join(',') + '\r\n';

/** GET /api/finance/dues/export?q&branch&onlyDue=1&overdue=1 → CSV of the dues list */
export const exportDues = async (req, res) => {
  try {
    let rows = await loadDues(req, { branch: req.query.branch, q: req.query.q });
    const onlyDue = ['1', 'true'].includes(String(req.query.onlyDue));
    const onlyOverdue = ['1', 'true'].includes(String(req.query.overdue));
    if (onlyDue) rows = rows.filter((r) => r.balance > 0);
    if (onlyOverdue) rows = rows.filter((r) => r.overdue > 0);
    rows.sort((a, b) => (b.overdue > 0) - (a.overdue > 0)
      || (a.nextDueDate ? new Date(a.nextDueDate) : Infinity) - (b.nextDueDate ? new Date(b.nextDueDate) : Infinity));

    const headers = [
      'Admission No', 'Student ID', 'Student Name', 'Phone', 'Branch', 'Course',
      'Fee', 'Paid', 'Balance', 'Late Fee', 'Overdue', 'Next Due Date', 'Next Due Amount', 'Last Paid On'
    ];
    let csv = csvRow(headers);
    for (const r of rows) {
      csv += csvRow([
        r.admissionNo, r.studentId, r.studentName, r.phone, r.branchCode, r.courseName,
        r.fee, r.paid, r.balance, r.lateFee || 0, r.overdue,
        r.nextDueDate ? istKey(r.nextDueDate) : '', r.nextDueAmount || 0,
        r.lastPaidOn ? istKey(r.lastPaidOn) : ''
      ]);
    }

    await recordAuditLog({
      action: 'FINANCE_DUES_EXPORT', admin: req.admin, targetType: 'Finance', targetId: null,
      details: { rows: rows.length }, req
    }).catch(() => {});

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="fee-dues-${istToday()}.csv"`);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send('﻿' + csv);
  } catch (error) {
    console.error('[exportDues Error]:', error.message);
    return fail(res, 500, 'Could not export the dues list.');
  }
};

// ---------------------------------------------------------------------------
// ONLINE PAYMENT (Razorpay) — inert until RAZORPAY_KEY_ID/SECRET are configured
// ---------------------------------------------------------------------------

/** GET /api/finance/me/pay/config → whether online payment is available, and the public key if so */
export const myPaymentConfig = async (req, res) => {
  return res.json({ success: true, data: { enabled: isRazorpayConfigured(), keyId: razorpayPublicKey() } });
};

/** POST /api/finance/me/pay/order { admissionId, amount } → Razorpay order for the student's own balance */
export const createOnlinePaymentOrder = async (req, res) => {
  try {
    if (!isRazorpayConfigured()) return fail(res, 503, 'Online payment is not set up yet. Please pay at the branch.');
    const { admissionId } = req.body || {};
    if (!isId(admissionId)) return fail(res, 400, 'Select the admission to pay for.');
    const admission = await Admission.findOne({ _id: admissionId, studentRef: req.student._id, status: 'approved' }).lean();
    if (!admission) return fail(res, 404, 'Admission not found.');
    if (admission.isFree) return fail(res, 400, 'This is a free / scholarship admission. No fee is due.');

    const paidMap = await paidByAdmission([admission._id]);
    const lateFee = await getLateFeeConfig();
    const st = feeState(admission, paidMap.get(String(admission._id))?.paid || 0, istToday(), lateFee);
    if (st.balance <= 0) return fail(res, 400, 'Fee is already fully paid.');

    const rawAmount = Number(String(req.body?.amount ?? st.balance).replace(/[^0-9.]/g, ''));
    const amount = toRupees(rawAmount || st.balance);
    if (!Number.isFinite(amount) || amount < 1) return fail(res, 400, 'Enter a valid amount.');
    if (amount > st.balance) return fail(res, 400, `Amount is more than the balance due (${inr(st.balance)}).`);

    const order = await createOrder(amount, admission.admissionNo);
    return res.json({
      success: true,
      data: { orderId: order.id, amount: order.amount, currency: order.currency, keyId: razorpayPublicKey(), admissionId: admission._id }
    });
  } catch (error) {
    console.error('[createOnlinePaymentOrder Error]:', error.message);
    return fail(res, 500, 'Could not start the online payment.');
  }
};

/** POST /api/finance/me/pay/verify { admissionId, orderId, paymentId, signature } → record a verified online payment */
export const verifyOnlinePayment = async (req, res) => {
  try {
    if (!isRazorpayConfigured()) return fail(res, 503, 'Online payment is not set up yet.');
    const { admissionId, orderId, paymentId, signature } = req.body || {};
    if (!isId(admissionId) || !orderId || !paymentId || !signature) return fail(res, 400, 'Missing payment details.');
    if (!verifyPaymentSignature({ orderId, paymentId, signature })) return fail(res, 400, 'Payment verification failed.');

    const existing = await Payment.findOne({ reference: paymentId, source: 'online' }).lean();
    if (existing) return res.json({ success: true, message: 'Payment already recorded.', data: existing });

    const admission = await Admission.findOne({ _id: admissionId, studentRef: req.student._id, status: 'approved' }).lean();
    if (!admission) return fail(res, 404, 'Admission not found.');

    const captured = await fetchPayment(paymentId);
    if (!captured || captured.status !== 'captured' || captured.orderId !== orderId) {
      return fail(res, 400, 'Payment could not be confirmed with Razorpay.');
    }
    // The order must have been created for this admission (createOrder puts the admissionNo in its receipt)
    const order = await fetchOrder(orderId);
    if (!order || order.receipt !== String(admission.admissionNo || '').slice(0, 40)) {
      return fail(res, 400, 'This payment does not belong to this admission.');
    }

    const paidMap = await paidByAdmission([admission._id]);
    const lateFee = await getLateFeeConfig();
    const st = feeState(admission, paidMap.get(String(admission._id))?.paid || 0, istToday(), lateFee);
    if (st.balance <= 0) return fail(res, 400, 'Fee is already fully paid.');

    // The actual captured amount from Razorpay, never a client-supplied figure
    const amount = toRupees(Math.min(captured.amountRupees, st.balance));

    const branch = await getBranch(admission.branchCode);
    const code = branch?.code || admission.branchCode;
    const series = branch?.billSeries || `${code}/RCP/`;
    const seq = await nextSeq(`receipt:${code}`);
    const receiptNo = `${series}${pad(seq, 5)}`;
    const gstNo = branch?.gstNo || '';
    const split = gstSplit(amount, gstNo ? GST_RATE : 0);

    const payment = await Payment.create({
      receiptNo,
      branchCode: admission.branchCode,
      studentRef: admission.studentRef,
      studentId: admission.studentId,
      studentName: admission.studentName,
      admissionId: admission._id,
      courseName: admission.courseName,
      amount,
      mode: 'upi',
      reference: paymentId,
      paidOn: new Date(),
      ...split,
      gstNo,
      note: `Online payment via Razorpay (order ${orderId})`,
      status: 'valid',
      source: 'online'
    });

    await syncEnrollment(admission);
    await recordAuditLog({
      action: 'PAYMENT_CREATE', admin: null, targetType: 'Payment', targetId: payment._id,
      details: { receiptNo, admissionNo: admission.admissionNo, studentId: admission.studentId, amount, mode: 'online', source: 'online' },
      req
    }).catch(() => {});
    broadcastRealtimeEvent('finance_updated');

    Student.findById(admission.studentRef).select('name email phone studentId').lean()
      .then((student) => sendFeeReceiptEmail({ payment, student, admission, by: null }))
      .catch((e) => console.error('[fee receipt email Error]:', e.message));

    return res.status(201).json({ success: true, message: `Payment of ${inr(amount)} received. Receipt ${receiptNo}.`, data: payment });
  } catch (error) {
    // A parallel verify call already recorded this payment (unique index on online references)
    if (error?.code === 11000 && error?.keyPattern?.reference) {
      const recorded = await Payment.findOne({ reference: req.body?.paymentId, source: 'online' }).lean().catch(() => null);
      if (recorded) return res.json({ success: true, message: 'Payment already recorded.', data: recorded });
    }
    console.error('[verifyOnlinePayment Error]:', error.message);
    return fail(res, 500, 'Could not record the online payment.');
  }
};

