/**
 * ============================================================================
 * CONTROLLER: COUNSELLING & ADMISSION (admissionController.js)   module: admissions
 * ============================================================================
 *   GET  /api/admissions/meta/students?q=   student search for the counselling form
 *   GET  /api/admissions                    list (status, q, branch) + status counts
 *   GET  /api/admissions/:id
 *   POST /api/admissions                    counselling form → status "pending"
 *   PUT  /api/admissions/:id                edit while pending
 *   POST /api/admissions/:id/approve        approver ≠ counsellor (unless owner)
 *   POST /api/admissions/:id/reject         { reason }
 *   POST /api/admissions/:id/cancel
 * Approval marks the student "admitted", puts them in the batch and creates
 * the Enrollment record the student's website "My Batch" page reads.
 */

import { Admission, Batch, Payment } from '../../models/Academic.js';
import { Student } from '../../models/Student.js';
import { Lead } from '../../models/Lead.js';
import { ensureStudentId, finalizeStudentId } from '../../services/studentIdService.js';
import { branchFilter } from '../../services/accessService.js';
import { Enrollment } from '../../models/Enrollment.js';
import { recordAuditLog } from '../../services/auditService.js';
import { syncEnrollment } from './financeController.js';
import { broadcastRealtimeEvent } from '../../services/realtimeService.js';
import { cleanText } from '../../utils/sanitizeInput.js';
import { sendWelcome } from '../../services/messagingService.js';
import { sendAdmissionWelcomeEmail } from '../../services/emailService.js';
import {
  isId, fail, istToday, isDateKey, nextSeq, pad, toRupees, pickBranch, scope, canSeeBranch,
  getBranch, staffName, searchRegex, pageParams
} from '../../services/opsHelpers.js';

export const ADMISSION_STATUSES = ['pending', 'approved', 'rejected', 'cancelled', 'completed'];
const OPEN_STATUSES = ['pending', 'approved'];

const text = (v, max = 120) => cleanText(String(v ?? '')).trim().slice(0, max);
const allBranches = (req) => Boolean(req.access?.isOwner || req.access?.branchScope === 'all');
const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const fmtDay = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '');
const sameCourse = (name) => new RegExp(`^${String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');

const findAdmission = (req, id) => (isId(id) ? Admission.findOne({ _id: id, ...scope(req) }) : null);

const publicAdmission = (a, extra = {}) => ({
  id: a._id,
  admissionNo: a.admissionNo,
  studentRef: a.studentRef,
  studentId: a.studentId,
  studentName: a.studentName,
  phone: a.phone,
  branchCode: a.branchCode,
  leadId: a.leadId || '',
  courseName: a.courseName,
  batchId: a.batchId || null,
  durationMonths: a.durationMonths || 0,
  feeTotal: a.feeTotal || 0,
  discount: a.discount || 0,
  feeFinal: a.feeFinal || 0,
  installments: (a.installments || []).map((i) => ({ no: i.no, dueDate: i.dueDate, amount: i.amount })),
  isFree: Boolean(a.isFree),
  scholarshipNote: a.scholarshipNote || '',
  notes: a.notes || '',
  counsellorId: a.counsellorId || null,
  counsellorName: a.counsellorName || '',
  status: a.status,
  approvedByName: a.approvedByName || '',
  approvedAt: a.approvedAt || null,
  rejectReason: a.rejectReason || '',
  enrollmentId: a.enrollmentId || '',
  createdAt: a.createdAt,
  updatedAt: a.updatedAt,
  ...extra
});

/** Installments from the form; [] when none given. Returns { error } or { list }. */
const readInstallments = (raw) => {
  if (raw === undefined || raw === null) return { list: [] };
  if (!Array.isArray(raw)) return { error: 'Installments must be a list' };
  if (raw.length > 24) return { error: 'At most 24 installments' };
  const list = [];
  for (const [i, row] of raw.entries()) {
    const day = String(row?.dueDate || '').slice(0, 10);
    const due = isDateKey(day) ? new Date(`${day}T00:00:00.000Z`) : new Date(row?.dueDate);
    if (!row?.dueDate || Number.isNaN(due.getTime())) return { error: `Installment ${i + 1}: invalid due date` };
    const amount = toRupees(row?.amount);
    if (amount <= 0) return { error: `Installment ${i + 1}: amount must be more than 0` };
    list.push({ dueDate: due, amount });
  }
  list.sort((a, b) => a.dueDate - b.dueDate);
  return { list: list.map((x, i) => ({ no: i + 1, ...x })) };
};

/**
 * Fee plan from the body, falling back to `current` (edit) for missing fields.
 * Returns { error } or { fee: { feeTotal, discount, feeFinal, isFree, scholarshipNote, installments } }.
 */
const readFeePlan = (body, current) => {
  const pick = (k, def) => (body[k] !== undefined ? body[k] : current ? current[k] : def);
  const isFree = Boolean(pick('isFree', false));
  const feeTotal = toRupees(pick('feeTotal', 0));
  const discount = toRupees(pick('discount', 0));
  if (discount > feeTotal) return { error: 'Discount cannot be more than the total fee' };
  const scholarshipNote = text(pick('scholarshipNote', ''), 300);

  if (isFree) {
    return { fee: { feeTotal, discount, feeFinal: 0, isFree, scholarshipNote, installments: [] } };
  }
  const feeFinal = feeTotal - discount;
  const { list, error } = readInstallments(body.installments !== undefined ? body.installments : current ? current.installments : undefined);
  if (error) return { error };
  let installments = list;
  if (!installments.length && feeFinal > 0) {
    installments = [{ no: 1, dueDate: new Date(`${istToday()}T00:00:00.000Z`), amount: feeFinal }];
  }
  const sum = installments.reduce((s, x) => s + x.amount, 0);
  if (sum !== feeFinal) {
    return { error: `Installments add up to ${rupees(sum)} but the final fee is ${rupees(feeFinal)}` };
  }
  return { fee: { feeTotal, discount, feeFinal, isFree, scholarshipNote, installments } };
};

/** Batch for an admission: same branch and still open. Returns { batch } or { error }. */
const readBatch = async (batchId, branchCode) => {
  if (!batchId) return { batch: null };
  if (!isId(batchId)) return { error: 'Invalid batch' };
  const batch = await Batch.findById(batchId).lean();
  if (!batch) return { error: 'Batch not found' };
  if (batch.branchCode !== branchCode) return { error: `Batch ${batch.code} belongs to branch ${batch.branchCode}` };
  if (['completed', 'cancelled'].includes(batch.status)) return { error: `Batch ${batch.code} is ${batch.status}` };
  return { batch };
};

// Months, in steps of half a month (45 days = 1.5)
const readDuration = (v) => {
  const n = Math.round(parseFloat(v) * 2) / 2;
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, 60);
};

// ---------------------------------------------------------------------------
// META: STUDENT SEARCH
// ---------------------------------------------------------------------------

export const searchStudents = async (req, res) => {
  try {
    const filter = { ...scope(req) };
    const q = String(req.query.q || '').trim();
    if (q) {
      const rx = searchRegex(q);
      filter.$or = [{ name: rx }, { studentId: rx }, { phone: rx }];
    }
    const branch = String(req.query.branch || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (branch && allBranches(req)) filter.branchCode = branch;
    const items = await Student.find(filter).select('studentId name phone branchCode status leadId isActive')
      .sort({ createdAt: -1 }).limit(20).lean();
    return res.json({
      success: true,
      data: items.map((s) => ({
        id: s._id, studentId: s.studentId || '', name: s.name, phone: s.phone,
        branchCode: s.branchCode || '', status: s.status, leadId: s.leadId || '', isActive: s.isActive !== false
      }))
    });
  } catch (error) {
    console.error('[searchStudents Error]:', error.message);
    return fail(res, 500, 'Failed to search students');
  }
};

// ---------------------------------------------------------------------------
// NEW STUDENT FOR AN ADMISSION (walk-in, or straight from a lead)
// Before this, a student existed only after an OTP login on the website, so a
// walk-in could not be admitted. Same mobile number = same student, never a copy.
// ---------------------------------------------------------------------------
const cleanPhone = (v) => String(v || '').replace(/[^0-9]/g, '').slice(-10);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const pickerStudent = (s) => ({
  id: s._id, studentId: s.studentId || '', name: s.name, phone: s.phone,
  branchCode: s.branchCode || '', status: s.status, leadId: s.leadId || '', isActive: s.isActive !== false
});

export const addStudentForAdmission = async (req, res) => {
  try {
    const body = req.body || {};
    let lead = null;
    if (body.leadRef) {
      const ref = String(body.leadRef).trim();
      lead = await Lead.findOne({ ...(isId(ref) ? { _id: ref } : { leadId: text(ref, 40) }), ...branchFilter(req.access) });
      if (!lead) return fail(res, 404, 'Lead not found in your branch');
    }

    const phone = cleanPhone(body.phone || lead?.phone);
    if (!/^[6-9]\d{9}$/.test(phone)) {
      return fail(res, 400, lead ? 'This lead has no valid 10-digit mobile number. Add it to the lead first.' : 'Enter a valid 10-digit mobile number');
    }
    const name = text(body.name || lead?.name, 80);
    if (name.length < 2) return fail(res, 400, 'Enter the student name');
    const email = text(body.email || lead?.email, 120).toLowerCase();
    if (email && !EMAIL_RE.test(email)) return fail(res, 400, 'Enter a valid email address');

    let student = await Student.findOne({ phone });
    let created = false;
    if (student) {
      if (student.branchCode && !canSeeBranch(req, student.branchCode)) {
        return fail(res, 409, `This mobile number is already a student of branch ${student.branchCode}`);
      }
      if (student.isActive === false) return fail(res, 400, 'This student account is blocked');
      if (lead && !student.leadId) student.leadId = lead.leadId || '';
      await ensureStudentId(student);
      await student.save();
    } else {
      const branchCode = pickBranch(req, body.branchCode || lead?.branchCode);
      if (!branchCode) return fail(res, 403, 'Your account is not linked to a branch');
      const branch = await getBranch(branchCode);
      if (!branch || !branch.code) return fail(res, 400, `Branch ${branchCode} does not exist`);
      student = new Student({
        phone, name, email,
        city: lead?.city || '', state: lead?.state || '',
        leadId: lead?.leadId || '', branchCode
      });
      await ensureStudentId(student);
      try {
        await student.save();
        created = true;
      } catch (saveErr) {
        if (saveErr.code !== 11000) throw saveErr; // same number saved a moment ago: use that one
        student = await Student.findOne({ phone });
        if (!student) throw saveErr;
      }
    }

    // Link this number's enquiries to the student (like the website OTP login does)
    await Lead.updateMany({ phone, studentId: { $in: [null, ''] } }, { $set: { studentId: student.studentId } }).catch(() => {});

    if (created) {
      await recordAuditLog({
        action: 'STUDENT_CREATE', admin: req.admin, targetType: 'Student', targetId: student.studentId,
        details: { name: student.name, branchCode: student.branchCode, fromLead: lead?.leadId || '' }, req
      });
      broadcastRealtimeEvent('students_updated');
    }
    return res.status(created ? 201 : 200).json({
      success: true,
      created,
      message: created ? `Student ${student.studentId} created` : `${student.name} (${student.studentId}) already exists. Using that student.`,
      data: pickerStudent(student),
      lead: lead ? { leadId: lead.leadId || '', course: lead.course || '', name: lead.name } : null
    });
  } catch (error) {
    console.error('[addStudentForAdmission Error]:', error.message);
    return fail(res, 500, 'Failed to add the student');
  }
};

// ---------------------------------------------------------------------------
// LIST / GET
// ---------------------------------------------------------------------------

export const listAdmissions = async (req, res) => {
  try {
    const { page, limit, skip } = pageParams(req, 25);
    const and = [scope(req)];
    const branch = String(req.query.branch || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (branch && allBranches(req)) and.push({ branchCode: branch });
    const q = String(req.query.q || '').trim();
    if (q) {
      const rx = searchRegex(q);
      and.push({ $or: [{ admissionNo: rx }, { studentName: rx }, { studentId: rx }, { phone: rx }, { courseName: rx }, { counsellorName: rx }] });
    }
    const base = { $and: [...and] };
    const filter = { $and: [...and] };
    const status = String(req.query.status || '');
    if (ADMISSION_STATUSES.includes(status)) filter.$and.push({ status });

    const [items, total, counts] = await Promise.all([
      Admission.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Admission.countDocuments(filter),
      Admission.aggregate([{ $match: base }, { $group: { _id: '$status', n: { $sum: 1 } } }])
    ]);
    const batchIds = [...new Set(items.map((a) => a.batchId).filter(Boolean).map(String))];
    const batches = await Batch.find({ _id: { $in: batchIds } }).select('code name').lean();
    const bmap = new Map(batches.map((b) => [String(b._id), b]));

    return res.json({
      success: true,
      data: items.map((a) => publicAdmission(a, { batchCode: a.batchId ? bmap.get(String(a.batchId))?.code || '' : '' })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      statusCounts: Object.fromEntries(counts.map((c) => [c._id, c.n]))
    });
  } catch (error) {
    console.error('[listAdmissions Error]:', error.message);
    return fail(res, 500, 'Failed to load admissions');
  }
};

export const getAdmission = async (req, res) => {
  try {
    const a = await findAdmission(req, req.params.id)?.lean();
    if (!a) return fail(res, 404, 'Admission not found');
    const [batch, student] = await Promise.all([
      a.batchId ? Batch.findById(a.batchId).select('code name courseName teacherName days startTime endTime startDate status capacity students').lean() : null,
      Student.findById(a.studentRef).select('studentId name phone email status branchCode').lean()
    ]);
    return res.json({
      success: true,
      data: publicAdmission(a, {
        batch: batch ? {
          id: batch._id, code: batch.code, name: batch.name, teacherName: batch.teacherName, days: batch.days,
          startTime: batch.startTime, endTime: batch.endTime, startDate: batch.startDate, status: batch.status,
          capacity: batch.capacity, studentCount: (batch.students || []).length
        } : null,
        student: student ? { id: student._id, studentId: student.studentId, name: student.name, phone: student.phone, email: student.email || '', status: student.status } : null
      })
    });
  } catch (error) {
    console.error('[getAdmission Error]:', error.message);
    return fail(res, 500, 'Failed to load admission');
  }
};

// ---------------------------------------------------------------------------
// CREATE / UPDATE
// ---------------------------------------------------------------------------

export const createAdmission = async (req, res) => {
  try {
    const body = req.body || {};
    if (!isId(body.studentRef)) return fail(res, 400, 'Please pick a student');
    const student = await Student.findOne({ _id: body.studentRef, ...scope(req) }).lean();
    if (!student) return fail(res, 404, 'Student not found');
    if (student.isActive === false) return fail(res, 400, 'This student account is blocked');

    const branchCode = pickBranch(req, body.branchCode || student.branchCode);
    if (!branchCode) return fail(res, 403, 'Your account is not linked to a branch');
    if (student.branchCode && student.branchCode !== branchCode) {
      return fail(res, 400, `Student belongs to branch ${student.branchCode}`);
    }
    const branch = await getBranch(branchCode);
    if (!branch || !branch.code) return fail(res, 400, `Branch ${branchCode} does not exist`);
    if (!canSeeBranch(req, branchCode)) return fail(res, 403, 'You cannot add admissions to this branch');

    const courseName = text(body.courseName, 120);
    if (courseName.length < 2) return fail(res, 400, 'Course name is required');

    const { batch, error: batchError } = await readBatch(body.batchId, branchCode);
    if (batchError) return fail(res, 400, batchError);
    const { fee, error: feeError } = readFeePlan(body, null);
    if (feeError) return fail(res, 400, feeError);

    const dup = await Admission.findOne({ studentRef: student._id, courseName: sameCourse(courseName), status: { $in: OPEN_STATUSES } })
      .select('admissionNo status').lean();
    if (dup) return fail(res, 409, `${student.name} already has a ${dup.status} admission (${dup.admissionNo}) for ${courseName}`);

    const admissionNo = `ADM-${branchCode}-${pad(await nextSeq(`admission:${branchCode}`))}`;
    const admission = await Admission.create({
      admissionNo,
      studentRef: student._id,
      studentId: student.studentId || '',
      studentName: student.name,
      phone: student.phone,
      branchCode,
      leadId: text(body.leadId, 40) || student.leadId || '',
      courseName,
      batchId: batch ? batch._id : null,
      durationMonths: readDuration(body.durationMonths),
      ...fee,
      notes: text(body.notes, 1000),
      counsellorId: req.admin._id,
      counsellorName: staffName(req),
      status: 'pending'
    });

    await recordAuditLog({
      action: 'ADMISSION_CREATE', admin: req.admin, targetType: 'Admission', targetId: admissionNo,
      details: { studentId: admission.studentId, courseName, feeFinal: admission.feeFinal, isFree: admission.isFree, batch: batch?.code || '' }, req
    });
    broadcastRealtimeEvent('admissions_updated');
    return res.status(201).json({ success: true, message: `Admission ${admissionNo} sent for approval`, data: publicAdmission(admission) });
  } catch (error) {
    console.error('[createAdmission Error]:', error.message);
    return fail(res, 500, 'Failed to save admission');
  }
};

export const updateAdmission = async (req, res) => {
  try {
    const admission = await findAdmission(req, req.params.id);
    if (!admission) return fail(res, 404, 'Admission not found');
    if (admission.status !== 'pending') return fail(res, 409, `Only pending admissions can be edited (this one is ${admission.status})`);

    const body = req.body || {};
    const next = {};
    if (body.courseName !== undefined) {
      next.courseName = text(body.courseName, 120);
      if (next.courseName.length < 2) return fail(res, 400, 'Course name is required');
    }
    if (body.batchId !== undefined) {
      const { batch, error } = await readBatch(body.batchId, admission.branchCode);
      if (error) return fail(res, 400, error);
      next.batchId = batch ? batch._id : null;
    }
    if (body.durationMonths !== undefined) next.durationMonths = readDuration(body.durationMonths);
    if (body.notes !== undefined) next.notes = text(body.notes, 1000);
    if (body.leadId !== undefined) next.leadId = text(body.leadId, 40);

    const feeKeys = ['feeTotal', 'discount', 'isFree', 'scholarshipNote', 'installments'];
    if (feeKeys.some((k) => body[k] !== undefined)) {
      const { fee, error } = readFeePlan(body, admission.toObject());
      if (error) return fail(res, 400, error);
      Object.assign(next, fee);
    }

    if (next.courseName && next.courseName.toLowerCase() !== admission.courseName.toLowerCase()) {
      const dup = await Admission.exists({
        _id: { $ne: admission._id }, studentRef: admission.studentRef,
        courseName: sameCourse(next.courseName), status: { $in: OPEN_STATUSES }
      });
      if (dup) return fail(res, 409, 'This student already has an open admission for that course');
    }

    const changes = {};
    for (const [k, v] of Object.entries(next)) {
      const before = admission[k];
      const norm = (x) => JSON.stringify(x?.toObject ? x.toObject() : x ?? null);
      if (norm(before) !== norm(v)) {
        changes[k] = { from: before?.toObject ? before.toObject() : before ?? null, to: v };
        admission[k] = v;
      }
    }
    if (!Object.keys(changes).length) return res.json({ success: true, message: 'No changes', data: publicAdmission(admission) });

    await admission.save();
    await recordAuditLog({ action: 'ADMISSION_UPDATE', admin: req.admin, targetType: 'Admission', targetId: admission.admissionNo, details: changes, req });
    broadcastRealtimeEvent('admissions_updated');
    return res.json({ success: true, message: 'Admission updated', data: publicAdmission(admission) });
  } catch (error) {
    console.error('[updateAdmission Error]:', error.message);
    return fail(res, 500, 'Failed to update admission');
  }
};

// ---------------------------------------------------------------------------
// APPROVE / REJECT / CANCEL
// ---------------------------------------------------------------------------

const paymentPlanText = (a) => {
  if (a.isFree || !a.feeFinal) return a.scholarshipNote ? `Free / Scholarship (${a.scholarshipNote})` : 'Free / Scholarship';
  const list = a.installments || [];
  if (list.length <= 1) return `Full Payment${list[0] ? ` (due ${fmtDay(list[0].dueDate)})` : ''}`;
  return `${list.length} Installments: ${list.map((i) => `${rupees(i.amount)} by ${fmtDay(i.dueDate)}`).join(', ')}`;
};

export const approveAdmission = async (req, res) => {
  try {
    const admission = await findAdmission(req, req.params.id);
    if (!admission) return fail(res, 404, 'Admission not found');
    if (admission.status !== 'pending') return fail(res, 409, `This admission is already ${admission.status}`);
    if (!req.access.isOwner && admission.counsellorId && String(admission.counsellorId) === String(req.admin._id)) {
      return fail(res, 403, 'Another staff member must approve an admission you counselled');
    }

    const student = await Student.findById(admission.studentRef);
    if (!student) return fail(res, 404, 'Student record not found');

    let batch = null;
    if (admission.batchId) {
      batch = await Batch.findById(admission.batchId).lean();
      if (!batch) return fail(res, 400, 'The selected batch no longer exists. Edit the admission first.');
      const already = (batch.students || []).some((s) => String(s) === String(student._id));
      if (!already && (batch.students || []).length >= batch.capacity) {
        return fail(res, 409, `Batch ${batch.code} is full (${batch.capacity}). Increase capacity or pick another batch.`);
      }
    }

    // Claim the approval atomically so two clicks cannot approve twice
    const claimed = await Admission.findOneAndUpdate(
      { _id: admission._id, status: 'pending' },
      { $set: { status: 'approved', approvedBy: req.admin._id, approvedByName: staffName(req), approvedAt: new Date() } },
      { returnDocument: 'after' }
    );
    if (!claimed) return fail(res, 409, 'This admission was just changed by someone else. Please refresh.');

    let enrollmentId = '';
    let addedToBatch = false;
    try {
      if (batch) {
        const r = await Batch.updateOne(
          { _id: batch._id, $or: [{ students: student._id }, { $expr: { $lt: [{ $size: '$students' }, '$capacity'] } }] },
          { $addToSet: { students: student._id } }
        );
        if (!r.matchedCount) throw Object.assign(new Error(`Batch ${batch.code} is full`), { status: 409 });
        addedToBatch = r.modifiedCount > 0;
      }

      const studentChanges = {};
      if (student.status === 'registered') { studentChanges.status = { from: 'registered', to: 'admitted' }; student.status = 'admitted'; }
      if (!student.branchCode) { studentChanges.branchCode = { from: '', to: claimed.branchCode }; student.branchCode = claimed.branchCode; }
      // First approved admission: trade the temporary id for a permanent, course-based one
      const studentIdBefore = student.studentId;
      await finalizeStudentId(student, claimed.courseName);
      if (student.studentId !== studentIdBefore) studentChanges.studentId = { from: studentIdBefore, to: student.studentId };
      if (Object.keys(studentChanges).length) await student.save();

      // Enrollment record → the student's website "My Batch" page (GET /api/enrollments)
      enrollmentId = `ENR-${claimed.admissionNo}`;
      const free = claimed.isFree || !claimed.feeFinal;
      const enrollment = {
        enrollmentId,
        studentId: String(student._id),
        studentName: student.name,
        studentEmail: student.email || '',
        studentPhone: student.phone,
        courseName: claimed.courseName,
        batchCode: batch?.code || 'To be assigned',
        timing: batch ? `${(batch.days || []).join(', ')} ${batch.startTime}–${batch.endTime}` : 'To be announced',
        mentor: batch?.teacherName || 'To be assigned',
        startDate: batch?.startDate ? fmtDay(batch.startDate) : 'To be announced',
        fee: rupees(claimed.feeFinal),
        feeInPaise: claimed.feeFinal * 100,
        paymentPlan: paymentPlanText(claimed),
        paidAmount: '₹0',
        paidAmountInPaise: 0,
        pendingAmount: rupees(claimed.feeFinal),
        pendingAmountInPaise: claimed.feeFinal * 100,
        feeStatus: free ? 'Paid' : 'Pending',
        paymentMethod: free ? 'Free / Scholarship' : 'Pending',
        status: 'Active',
        notes: `Admission ${claimed.admissionNo} (counsellor ${claimed.counsellorName}, approved by ${claimed.approvedByName})`
      };
      await Enrollment.updateOne({ enrollmentId }, { $set: enrollment }, { upsert: true });
      claimed.enrollmentId = enrollmentId;
      claimed.studentId = student.studentId;
      await claimed.save();

      await recordAuditLog({
        action: 'ADMISSION_APPROVE', admin: req.admin, targetType: 'Admission', targetId: claimed.admissionNo,
        details: { studentId: claimed.studentId, courseName: claimed.courseName, batch: batch?.code || '', enrollmentId, student: studentChanges }, req
      });
    } catch (sideError) {
      // Undo so the admission can be approved again after the problem is fixed
      await Admission.updateOne({ _id: claimed._id }, { $set: { status: 'pending', approvedBy: null, approvedByName: '', approvedAt: null, enrollmentId: '' } });
      if (addedToBatch) await Batch.updateOne({ _id: batch._id }, { $pull: { students: student._id } });
      if (enrollmentId) await Enrollment.deleteOne({ enrollmentId });
      if (sideError.status) return fail(res, sideError.status, sideError.message);
      throw sideError;
    }

    // WhatsApp welcome (Student ID + how to log in). Only through the Cloud API template,
    // only once, never blocks the approval; staff can also send it from the admission panel.
    sendWelcome({ admission: claimed, student, auto: true }).catch((e) => console.error('[welcome WhatsApp Error]:', e.message));
    // Welcome email (Student ID + how to log in), same once-only rule as the WhatsApp message above
    sendAdmissionWelcomeEmail({ admission: claimed, student, auto: true }).catch((e) => console.error('[welcome email Error]:', e.message));

    // The enquiry this admission came from is now won: mark the lead Enrolled
    if (claimed.leadId) {
      Lead.updateOne(
        { leadId: claimed.leadId },
        { $set: { status: 'Enrolled', ...(student.studentId ? { studentId: student.studentId } : {}) } }
      ).then((r) => { if (r.modifiedCount) broadcastRealtimeEvent('leads_updated'); })
        .catch((e) => console.error('[lead enrolled Error]:', e.message));
    }

    broadcastRealtimeEvent('students_updated');
    broadcastRealtimeEvent('admissions_updated');
    broadcastRealtimeEvent('enrollments_updated');
    if (batch) broadcastRealtimeEvent('batches_updated');
    return res.json({ success: true, message: `Admission ${claimed.admissionNo} approved`, data: publicAdmission(claimed) });
  } catch (error) {
    console.error('[approveAdmission Error]:', error.message);
    return fail(res, 500, 'Failed to approve admission');
  }
};

export const rejectAdmission = async (req, res) => {
  try {
    const admission = await findAdmission(req, req.params.id);
    if (!admission) return fail(res, 404, 'Admission not found');
    if (admission.status !== 'pending') return fail(res, 409, `Only pending admissions can be rejected (this one is ${admission.status})`);
    const reason = text(req.body?.reason, 500);
    if (reason.length < 3) return fail(res, 400, 'Please write the reason for rejection');

    admission.status = 'rejected';
    admission.rejectReason = reason;
    await admission.save();
    await recordAuditLog({
      action: 'ADMISSION_REJECT', admin: req.admin, targetType: 'Admission', targetId: admission.admissionNo,
      details: { reason, studentId: admission.studentId, courseName: admission.courseName }, req
    });
    broadcastRealtimeEvent('admissions_updated');
    return res.json({ success: true, message: 'Admission rejected', data: publicAdmission(admission) });
  } catch (error) {
    console.error('[rejectAdmission Error]:', error.message);
    return fail(res, 500, 'Failed to reject admission');
  }
};

export const cancelAdmission = async (req, res) => {
  try {
    const admission = await findAdmission(req, req.params.id);
    if (!admission) return fail(res, 404, 'Admission not found');
    if (!OPEN_STATUSES.includes(admission.status)) return fail(res, 409, `This admission is already ${admission.status}`);
    const reason = text(req.body?.reason, 500);
    const wasApproved = admission.status === 'approved';

    admission.status = 'cancelled';
    if (reason) admission.rejectReason = reason;
    await admission.save();

    // An approved admission also leaves the batch and its enrollment is cancelled
    if (wasApproved) {
      if (admission.batchId) await Batch.updateOne({ _id: admission.batchId }, { $pull: { students: admission.studentRef } });
      if (admission.enrollmentId) await Enrollment.updateOne({ enrollmentId: admission.enrollmentId }, { $set: { status: 'Cancelled' } });
    }
    await recordAuditLog({
      action: 'ADMISSION_UPDATE', admin: req.admin, targetType: 'Admission', targetId: admission.admissionNo,
      details: { status: { from: wasApproved ? 'approved' : 'pending', to: 'cancelled' }, reason }, req
    });
    broadcastRealtimeEvent('admissions_updated');
    if (wasApproved) { broadcastRealtimeEvent('enrollments_updated'); broadcastRealtimeEvent('batches_updated'); }
    return res.json({ success: true, message: 'Admission cancelled', data: publicAdmission(admission) });
  } catch (error) {
    console.error('[cancelAdmission Error]:', error.message);
    return fail(res, 500, 'Failed to cancel admission');
  }
};

/**
 * POST /api/admissions/:id/adjust-fee
 * Change an APPROVED admission's fee plan (discount, scholarship, re-split installments).
 * Only on an approved admission — a pending one is edited via PUT /api/admissions/:id instead.
 * The new final fee can never be set below what the student has already paid.
 */
export const adjustAdmissionFee = async (req, res) => {
  try {
    const admission = await findAdmission(req, req.params.id);
    if (!admission) return fail(res, 404, 'Admission not found');
    if (admission.status !== 'approved') return fail(res, 409, 'Only an approved admission\'s fee plan can be adjusted here.');

    const { fee, error } = readFeePlan(req.body || {}, admission);
    if (error) return fail(res, 400, error);

    const paidAgg = await Payment.aggregate([
      { $match: { admissionId: admission._id, status: 'valid' } },
      { $group: { _id: null, paid: { $sum: '$amount' } } }
    ]);
    const paid = paidAgg[0]?.paid || 0;
    if (!fee.isFree && fee.feeFinal < paid) {
      return fail(res, 400, `New final fee (${rupees(fee.feeFinal)}) cannot be less than what's already paid (${rupees(paid)}). Record a refund first if the fee is genuinely going down.`);
    }
    if (fee.isFree && paid > 0) {
      return fail(res, 400, `This admission has ${rupees(paid)} already paid — it cannot be marked free/scholarship. Adjust the fee instead.`);
    }

    const before = {
      feeTotal: admission.feeTotal, discount: admission.discount, feeFinal: admission.feeFinal,
      isFree: admission.isFree, scholarshipNote: admission.scholarshipNote,
      installments: (admission.installments || []).map((i) => ({ no: i.no, dueDate: i.dueDate, amount: i.amount }))
    };

    admission.feeTotal = fee.feeTotal;
    admission.discount = fee.discount;
    admission.feeFinal = fee.feeFinal;
    admission.isFree = fee.isFree;
    admission.scholarshipNote = fee.scholarshipNote;
    admission.installments = fee.installments;
    await admission.save();

    await syncEnrollment(admission.toObject());

    await recordAuditLog({
      action: 'ADMISSION_FEE_ADJUST', admin: req.admin, targetType: 'Admission', targetId: admission.admissionNo,
      details: { studentId: admission.studentId, before, after: fee }, req
    });
    broadcastRealtimeEvent('admissions_updated');
    broadcastRealtimeEvent('enrollments_updated');
    broadcastRealtimeEvent('finance_updated');
    return res.json({ success: true, message: `Fee plan for ${admission.admissionNo} updated`, data: publicAdmission(admission) });
  } catch (error) {
    console.error('[adjustAdmissionFee Error]:', error.message);
    return fail(res, 500, 'Failed to adjust the fee plan');
  }
};
