/**
 * ============================================================================
 * CONTROLLER: CERTIFICATES & PUBLIC VERIFICATION (certificateController.js)
 * ============================================================================
 * Rules (from the portal plan, section 10):
 *  - Eligible = approved admission + at least 75% attendance in its batch +
 *    full fee paid (or a free course) + no certificate already issued.
 *  - Only the owner may issue a certificate that fails a rule, and must say why.
 *  - Number: CG-<BRANCH>-<YEAR>-0001 (running per branch per year).
 *  - A wrong certificate is revoked (never deleted) and a new one issued.
 *  - The public verify page shows name, course, batch, branch, date, grade and
 *    status only: never phone, email or internal IDs.
 */

import { Admission, Attendance, Batch, Certificate, CertificateRequest, Payment } from '../../models/Academic.js';
import { Student } from '../../models/Student.js';
import { Branch } from '../../models/Branch.js';
import { recordAuditLog } from '../../services/auditService.js';
import { broadcastRealtimeEvent } from '../../services/realtimeService.js';
import { cleanText } from '../../utils/sanitizeInput.js';
import {
  isId, fail, istToday, isDateKey, nextSeq, pad, scope, canSeeBranch, staffName, searchRegex, pageParams
} from '../../services/opsHelpers.js';
import { attendancePercent, percentFrom } from './attendanceController.js';

export const MIN_ATTENDANCE = 75;
const READY_STATUSES = ['approved', 'completed'];
const CERT_NO_RE = /^[A-Z0-9-]{4,40}$/;

const feeSummary = (admission, paid) => {
  const feeFinal = Number(admission.feeFinal) || 0;
  const isFree = Boolean(admission.isFree);
  return { feeFinal, paid, due: isFree ? 0 : Math.max(0, feeFinal - paid), isFree, cleared: isFree || paid >= feeFinal };
};

/** Turn the raw facts into { eligible, reasons } */
const judge = ({ admission, attendance, fee, existing }) => {
  const reasons = [];
  if (!READY_STATUSES.includes(admission.status)) reasons.push(`Admission is ${admission.status}, not approved.`);
  if (!admission.batchId) reasons.push('No batch assigned to this admission.');
  else if (attendance.percent < MIN_ATTENDANCE) {
    reasons.push(attendance.counted
      ? `Attendance is ${attendance.percent}% (needs ${MIN_ATTENDANCE}%).`
      : 'No attendance recorded yet.');
  }
  if (!fee.cleared) reasons.push(`Fee due: Rs ${fee.due.toLocaleString('en-IN')} of Rs ${fee.feeFinal.toLocaleString('en-IN')}.`);
  if (existing) reasons.push(`Certificate ${existing.certNo} is already issued.`);
  return { eligible: reasons.length === 0, reasons };
};

/** Full eligibility for one admission document */
const eligibilityOf = async (admission) => {
  const [attendance, paidRows, existing] = await Promise.all([
    admission.batchId ? attendancePercent(admission.studentRef, admission.batchId) : Promise.resolve({ present: 0, late: 0, absent: 0, leave: 0, counted: 0, percent: 0 }),
    Payment.aggregate([
      { $match: { admissionId: admission._id, status: 'valid' } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]),
    Certificate.findOne({ admissionId: admission._id, status: 'issued' }).select('certNo').lean()
  ]);
  const fee = feeSummary(admission, paidRows[0]?.total || 0);
  return { ...judge({ admission, attendance, fee, existing }), attendance, fee, existingCertNo: existing?.certNo || '' };
};

const loadAdmission = async (req, id) => {
  if (!isId(id)) return null;
  const admission = await Admission.findById(id).lean();
  if (!admission || !canSeeBranch(req, admission.branchCode)) return null;
  return admission;
};

const verifyUrl = (certNo) => `https://codegurru.in/verify/${encodeURIComponent(certNo)}`;

const branchInfo = async (codes) => {
  const list = await Branch.find({ code: { $in: [...new Set(codes.filter(Boolean))] } }).select('code title city').lean();
  return new Map(list.map((b) => [b.code, { title: b.title, city: b.city || '' }]));
};

const publicCert = (c, branch) => ({
  id: c._id,
  certNo: c.certNo,
  studentRef: c.studentRef,
  studentId: c.studentId || '',
  studentName: c.studentName,
  courseName: c.courseName,
  batchId: c.batchId,
  batchCode: c.batchCode || '',
  admissionId: c.admissionId,
  branchCode: c.branchCode || '',
  branch: branch || null,
  issueDate: c.issueDate,
  grade: c.grade || '',
  attendancePct: c.attendancePct || 0,
  status: c.status,
  revokeReason: c.revokeReason || '',
  overrideNote: c.overrideNote || '',
  issuedByName: c.issuedByName || '',
  createdAt: c.createdAt,
  updatedAt: c.updatedAt,
  verifyUrl: verifyUrl(c.certNo)
});

// ---------------------------------------------------------------------------
// PUBLIC
// ---------------------------------------------------------------------------

/** GET /api/certificates/verify/:certNo (no login) */
export const verifyCertificate = async (req, res) => {
  try {
    const certNo = String(req.params.certNo || '').toUpperCase().trim();
    if (!CERT_NO_RE.test(certNo)) return fail(res, 404, 'Certificate not found.');
    const c = await Certificate.findOne({ certNo })
      .select('certNo studentName courseName batchCode branchCode issueDate grade status -_id')
      .lean();
    if (!c) return fail(res, 404, 'Certificate not found.');
    const branch = c.branchCode
      ? await Branch.findOne({ code: c.branchCode }).select('title city -_id').lean()
      : null;
    res.set('Cache-Control', 'public, max-age=60');
    return res.json({
      success: true,
      data: {
        certNo: c.certNo,
        studentName: c.studentName,
        courseName: c.courseName,
        batchCode: c.batchCode || '',
        branch: branch ? { title: branch.title, city: branch.city || '' } : null,
        issueDate: c.issueDate,
        grade: c.grade || '',
        status: c.status
      }
    });
  } catch (error) {
    console.error('[verifyCertificate Error]:', error.message);
    return fail(res, 500, 'Could not check the certificate right now.');
  }
};

// ---------------------------------------------------------------------------
// STAFF
// ---------------------------------------------------------------------------

/** GET /api/certificates/eligibility?admissionId= */
export const getEligibility = async (req, res) => {
  try {
    const admission = await loadAdmission(req, req.query.admissionId);
    if (!admission) return fail(res, 404, 'Admission not found.');
    const result = await eligibilityOf(admission);
    return res.json({ success: true, minAttendance: MIN_ATTENDANCE, ...result });
  } catch (error) {
    console.error('[getEligibility Error]:', error.message);
    return fail(res, 500, 'Could not check eligibility.');
  }
};

/** GET /api/certificates/admissions-ready → approved admissions with an eligibility summary */
export const listReadyAdmissions = async (req, res) => {
  try {
    const filter = { ...scope(req), status: 'approved' };
    if (req.query.q) {
      const rx = searchRegex(req.query.q);
      filter.$or = [{ studentName: rx }, { studentId: rx }, { admissionNo: rx }, { courseName: rx }, { phone: rx }];
    }
    const admissions = await Admission.find(filter).sort({ approvedAt: -1, createdAt: -1 }).limit(300).lean();
    if (!admissions.length) return res.json({ success: true, minAttendance: MIN_ATTENDANCE, data: [] });

    const ids = admissions.map((a) => a._id);
    const withBatch = admissions.filter((a) => a.batchId);
    const [payments, certs, attRows, batches] = await Promise.all([
      Payment.aggregate([
        { $match: { admissionId: { $in: ids }, status: 'valid' } },
        { $group: { _id: '$admissionId', total: { $sum: '$amount' } } }
      ]),
      Certificate.find({ admissionId: { $in: ids }, status: 'issued' }).select('admissionId certNo').lean(),
      withBatch.length ? Attendance.aggregate([
        {
          $match: {
            auditStatus: 'approved',
            studentRef: { $in: withBatch.map((a) => a.studentRef) },
            batchId: { $in: withBatch.map((a) => a.batchId) }
          }
        },
        { $group: { _id: { s: '$studentRef', b: '$batchId', st: '$status' }, n: { $sum: 1 } } }
      ]) : Promise.resolve([]),
      Batch.find({ _id: { $in: withBatch.map((a) => a.batchId) } }).select('code name status endDate').lean()
    ]);
    const paidOf = new Map(payments.map((p) => [String(p._id), p.total]));
    const certOf = new Map(certs.map((c) => [String(c.admissionId), c]));
    const batchOf = new Map(batches.map((b) => [String(b._id), b]));
    const att = new Map();
    for (const r of attRows) {
      const key = `${r._id.s}:${r._id.b}`;
      if (!att.has(key)) att.set(key, { present: 0, late: 0, absent: 0, leave: 0 });
      if (r._id.st in att.get(key)) att.get(key)[r._id.st] = r.n;
    }

    const data = admissions.map((a) => {
      const t = (a.batchId && att.get(`${a.studentRef}:${a.batchId}`)) || { present: 0, late: 0, absent: 0, leave: 0 };
      const attendance = { ...t, counted: t.present + t.late + t.absent, percent: percentFrom(t) ?? 0 };
      const fee = feeSummary(a, paidOf.get(String(a._id)) || 0);
      const existing = certOf.get(String(a._id));
      const batch = a.batchId ? batchOf.get(String(a.batchId)) : null;
      return {
        admissionId: a._id,
        admissionNo: a.admissionNo,
        studentRef: a.studentRef,
        studentId: a.studentId || '',
        studentName: a.studentName || '',
        courseName: a.courseName,
        branchCode: a.branchCode,
        durationMonths: a.durationMonths || 0,
        batchId: a.batchId,
        batchCode: batch?.code || '',
        batchName: batch?.name || '',
        batchStatus: batch?.status || '',
        attendance,
        fee,
        existingCertNo: existing?.certNo || '',
        ...judge({ admission: a, attendance, fee, existing })
      };
    });
    return res.json({ success: true, minAttendance: MIN_ATTENDANCE, data });
  } catch (error) {
    console.error('[listReadyAdmissions Error]:', error.message);
    return fail(res, 500, 'Could not load admissions.');
  }
};

/**
 * Shared core: check eligibility and create the Certificate document for one
 * admission. Used both by the direct "issue" route and by request-approval.
 * Returns { ok: true, cert, check } or { ok: false, status, message, check }.
 */
const issueCore = async (admission, { grade, overrideNote, issueDate, req }) => {
  const check = await eligibilityOf(admission);
  if (!READY_STATUSES.includes(admission.status)) return { ok: false, status: 400, message: 'Admission is not approved.', check };
  if (check.existingCertNo) return { ok: false, status: 409, message: `Certificate ${check.existingCertNo} is already issued. Revoke it first to issue a new one.`, check };
  if (!check.eligible) {
    if (!req.access?.isOwner) return { ok: false, status: 403, message: 'Not eligible yet. Only the owner can issue it with an override note.', check };
    if (overrideNote.length < 5) return { ok: false, status: 400, message: 'Write why this certificate is being issued despite the rules (override note).', check };
  }

  const student = await Student.findById(admission.studentRef).select('name legalName studentId').lean();
  if (!student) return { ok: false, status: 404, message: 'Student not found.', check };
  const batch = admission.batchId ? await Batch.findById(admission.batchId).select('code').lean() : null;

  const branch = String(admission.branchCode || '').toUpperCase();
  const year = new Date(issueDate.getTime() + 5.5 * 3600 * 1000).getUTCFullYear();
  const certNo = `CG-${branch}-${year}-${pad(await nextSeq(`cert:${branch}:${year}`))}`;

  let cert;
  try {
    cert = await Certificate.create({
      certNo,
      studentRef: admission.studentRef,
      studentId: student.studentId || admission.studentId || '',
      studentName: student.legalName || student.name || admission.studentName,
      courseName: admission.courseName,
      batchId: admission.batchId || null,
      batchCode: batch?.code || '',
      admissionId: admission._id,
      branchCode: branch,
      issueDate,
      grade,
      attendancePct: check.attendance.percent,
      status: 'issued',
      overrideNote: check.eligible ? '' : overrideNote,
      issuedBy: req.admin?._id || null,
      issuedByName: staffName(req)
    });
  } catch (e) {
    if (e?.code === 11000) return { ok: false, status: 409, message: 'A certificate is already issued for this admission.', check };
    throw e;
  }
  await Student.updateOne({ _id: admission.studentRef }, { $set: { status: 'completed' } });

  await recordAuditLog({
    action: 'CERT_ISSUE',
    admin: req.admin,
    targetType: 'Certificate',
    targetId: cert._id,
    details: {
      certNo,
      studentId: cert.studentId,
      admissionNo: admission.admissionNo,
      attendancePct: cert.attendancePct,
      override: !check.eligible,
      ...(check.eligible ? {} : { reasons: check.reasons, overrideNote })
    },
    req
  });
  broadcastRealtimeEvent('certificates');
  return { ok: true, cert, check, branch };
};

const parseIssueDate = (raw) => {
  if (!raw) return { issueDate: new Date() };
  const key = String(raw).slice(0, 10);
  if (!isDateKey(key)) return { error: 'Issue date must be YYYY-MM-DD.' };
  if (key > istToday()) return { error: 'Issue date cannot be in the future.' };
  const issueDate = new Date(`${key}T00:00:00+05:30`);
  if (Number.isNaN(issueDate.getTime())) return { error: 'Issue date is not valid.' };
  return { issueDate };
};

/** POST /api/certificates { admissionId, grade, issueDate?, overrideNote? } */
export const issueCertificate = async (req, res) => {
  try {
    const body = req.body || {};
    const admission = await loadAdmission(req, body.admissionId);
    if (!admission) return fail(res, 404, 'Admission not found.');

    const grade = cleanText(String(body.grade || '')).slice(0, 20);
    const overrideNote = cleanText(String(body.overrideNote || '')).slice(0, 300);
    const { issueDate, error } = parseIssueDate(body.issueDate);
    if (error) return fail(res, 400, error);

    const result = await issueCore(admission, { grade, overrideNote, issueDate, req });
    if (!result.ok) return fail(res, result.status, result.message, result.check);

    const map = await branchInfo([result.branch]);
    return res.status(201).json({ success: true, message: `Certificate ${result.cert.certNo} issued.`, data: publicCert(result.cert.toObject(), map.get(result.branch)) });
  } catch (error) {
    console.error('[issueCertificate Error]:', error.message);
    return fail(res, 500, 'Could not issue the certificate.');
  }
};

// ---------------------------------------------------------------------------
// CERTIFICATE REQUESTS (student applies → staff approves/rejects)
// ---------------------------------------------------------------------------

/** POST /api/portal/me/certificate-request { admissionId } (student) */
export const requestCertificate = async (req, res) => {
  try {
    const admissionId = req.body?.admissionId;
    if (!isId(admissionId)) return fail(res, 400, 'Admission not found.');
    const admission = await Admission.findOne({ _id: admissionId, studentRef: req.student._id }).lean();
    if (!admission) return fail(res, 404, 'Admission not found.');
    if (!READY_STATUSES.includes(admission.status)) return fail(res, 400, 'This admission is not approved yet.');

    const existingCert = await Certificate.findOne({ admissionId, status: 'issued' }).select('certNo').lean();
    if (existingCert) return fail(res, 409, `Your certificate (${existingCert.certNo}) is already issued.`);

    const pending = await CertificateRequest.findOne({ admissionId, status: 'pending' }).lean();
    if (pending) return fail(res, 409, 'Your request is already pending with the institute.');

    const st = req.student;
    let request;
    try {
      request = await CertificateRequest.create({
        studentRef: st._id,
        studentId: st.studentId || '',
        studentName: st.legalName || st.name,
        admissionId: admission._id,
        courseName: admission.courseName,
        branchCode: String(admission.branchCode || '').toUpperCase()
      });
    } catch (e) {
      if (e?.code === 11000) return fail(res, 409, 'Your request is already pending with the institute.');
      throw e;
    }
    broadcastRealtimeEvent('certificateRequests');
    return res.status(201).json({ success: true, message: 'Certificate request sent. The institute will review it.', data: { id: request._id, status: request.status } });
  } catch (error) {
    console.error('[requestCertificate Error]:', error.message);
    return fail(res, 500, 'Could not send your request.');
  }
};

/** GET /api/certificates/requests?status=pending (staff; default pending) */
export const listCertificateRequests = async (req, res) => {
  try {
    const filter = { ...scope(req) };
    if (['pending', 'approved', 'rejected'].includes(req.query.status)) filter.status = req.query.status;
    else filter.status = 'pending';
    const requests = await CertificateRequest.find(filter).sort({ createdAt: -1 }).limit(300).lean();
    if (!requests.length) return res.json({ success: true, data: [] });

    const admissions = await Admission.find({ _id: { $in: requests.map((r) => r.admissionId) } }).lean();
    const admOf = new Map(admissions.map((a) => [String(a._id), a]));
    const eligibility = new Map();
    for (const a of admissions) eligibility.set(String(a._id), await eligibilityOf(a));

    const data = requests.map((r) => {
      const a = admOf.get(String(r.admissionId));
      const e = eligibility.get(String(r.admissionId));
      return {
        id: r._id,
        studentId: r.studentId,
        studentName: r.studentName,
        admissionId: r.admissionId,
        admissionNo: a?.admissionNo || '',
        courseName: r.courseName,
        branchCode: r.branchCode,
        status: r.status,
        requestedAt: r.requestedAt,
        decidedAt: r.decidedAt,
        decidedByName: r.decidedByName,
        rejectReason: r.rejectReason,
        eligible: e?.eligible ?? false,
        reasons: e?.reasons || [],
        attendancePct: e?.attendance?.percent ?? 0,
        feeDue: e?.fee?.due ?? 0
      };
    });
    return res.json({ success: true, data });
  } catch (error) {
    console.error('[listCertificateRequests Error]:', error.message);
    return fail(res, 500, 'Could not load certificate requests.');
  }
};

/** POST /api/certificates/requests/:id/approve { grade?, issueDate?, overrideNote? } (staff) */
export const approveCertificateRequest = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Request not found.');
    const request = await CertificateRequest.findById(req.params.id);
    if (!request || !canSeeBranch(req, request.branchCode)) return fail(res, 404, 'Request not found.');
    if (request.status !== 'pending') return fail(res, 400, 'This request has already been decided.');

    const admission = await loadAdmission(req, request.admissionId);
    if (!admission) return fail(res, 404, 'Admission not found.');

    const body = req.body || {};
    const grade = cleanText(String(body.grade || '')).slice(0, 20);
    const overrideNote = cleanText(String(body.overrideNote || '')).slice(0, 300);
    const { issueDate, error } = parseIssueDate(body.issueDate);
    if (error) return fail(res, 400, error);

    const result = await issueCore(admission, { grade, overrideNote, issueDate, req });
    if (!result.ok) return fail(res, result.status, result.message, result.check);

    request.status = 'approved';
    request.decidedAt = new Date();
    request.decidedBy = req.admin?._id || null;
    request.decidedByName = staffName(req);
    request.certificateId = result.cert._id;
    await request.save();

    broadcastRealtimeEvent('certificateRequests');
    const map = await branchInfo([result.branch]);
    return res.json({ success: true, message: `Certificate ${result.cert.certNo} issued.`, data: publicCert(result.cert.toObject(), map.get(result.branch)) });
  } catch (error) {
    console.error('[approveCertificateRequest Error]:', error.message);
    return fail(res, 500, 'Could not approve this request.');
  }
};

/** POST /api/certificates/requests/:id/reject { reason } (staff) */
export const rejectCertificateRequest = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Request not found.');
    const reason = cleanText(String(req.body?.reason || '')).slice(0, 300);
    if (reason.length < 3) return fail(res, 400, 'Please give a reason for rejecting.');
    const request = await CertificateRequest.findById(req.params.id);
    if (!request || !canSeeBranch(req, request.branchCode)) return fail(res, 404, 'Request not found.');
    if (request.status !== 'pending') return fail(res, 400, 'This request has already been decided.');

    request.status = 'rejected';
    request.decidedAt = new Date();
    request.decidedBy = req.admin?._id || null;
    request.decidedByName = staffName(req);
    request.rejectReason = reason;
    await request.save();

    await recordAuditLog({
      action: 'CERT_REQUEST_REJECT',
      admin: req.admin,
      targetType: 'CertificateRequest',
      targetId: request._id,
      details: { studentId: request.studentId, admissionId: request.admissionId, reason },
      req
    });
    broadcastRealtimeEvent('certificateRequests');
    return res.json({ success: true, message: 'Request rejected.', data: { id: request._id, status: request.status } });
  } catch (error) {
    console.error('[rejectCertificateRequest Error]:', error.message);
    return fail(res, 500, 'Could not reject this request.');
  }
};

/** GET /api/certificates?q&status&branch&page&limit */
export const listCertificates = async (req, res) => {
  try {
    const { page, limit, skip } = pageParams(req, 50);
    const filter = { ...scope(req) };
    if (['issued', 'revoked'].includes(req.query.status)) filter.status = req.query.status;
    if (req.query.branch) {
      const code = String(req.query.branch).toUpperCase().trim();
      if (!canSeeBranch(req, code)) return res.json({ success: true, data: [], total: 0, page, limit });
      filter.branchCode = code;
    }
    if (req.query.q) {
      const rx = searchRegex(req.query.q);
      filter.$or = [{ certNo: rx }, { studentName: rx }, { studentId: rx }, { courseName: rx }, { batchCode: rx }];
    }
    const [rows, total] = await Promise.all([
      Certificate.find(filter).sort({ issueDate: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      Certificate.countDocuments(filter)
    ]);
    const map = await branchInfo(rows.map((r) => r.branchCode));
    return res.json({ success: true, data: rows.map((r) => publicCert(r, map.get(r.branchCode))), total, page, limit });
  } catch (error) {
    console.error('[listCertificates Error]:', error.message);
    return fail(res, 500, 'Could not load certificates.');
  }
};

/** GET /api/certificates/:id */
export const getCertificate = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Certificate not found.');
    const c = await Certificate.findById(req.params.id).lean();
    if (!c || !canSeeBranch(req, c.branchCode)) return fail(res, 404, 'Certificate not found.');
    const [map, batch, admission] = await Promise.all([
      branchInfo([c.branchCode]),
      c.batchId ? Batch.findById(c.batchId).select('code name startDate endDate').lean() : null,
      c.admissionId ? Admission.findById(c.admissionId).select('admissionNo durationMonths approvedAt').lean() : null
    ]);
    return res.json({
      success: true,
      data: {
        ...publicCert(c, map.get(c.branchCode)),
        batchName: batch?.name || '',
        batchStart: batch?.startDate || null,
        batchEnd: batch?.endDate || null,
        admissionNo: admission?.admissionNo || '',
        durationMonths: admission?.durationMonths || 0
      }
    });
  } catch (error) {
    console.error('[getCertificate Error]:', error.message);
    return fail(res, 500, 'Could not load the certificate.');
  }
};

/** POST /api/certificates/:id/revoke { reason } */
export const revokeCertificate = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Certificate not found.');
    const reason = cleanText(String(req.body?.reason || '')).slice(0, 300);
    if (reason.length < 3) return fail(res, 400, 'Please give a reason for revoking.');
    const cert = await Certificate.findById(req.params.id);
    if (!cert || !canSeeBranch(req, cert.branchCode)) return fail(res, 404, 'Certificate not found.');
    if (cert.status === 'revoked') return fail(res, 400, 'Certificate is already revoked.');
    cert.status = 'revoked';
    cert.revokeReason = reason;
    await cert.save();
    await recordAuditLog({
      action: 'CERT_REVOKE',
      admin: req.admin,
      targetType: 'Certificate',
      targetId: cert._id,
      details: { certNo: cert.certNo, studentId: cert.studentId, reason },
      req
    });
    broadcastRealtimeEvent('certificates');
    return res.json({ success: true, message: `Certificate ${cert.certNo} revoked.`, data: { id: cert._id, status: cert.status, revokeReason: cert.revokeReason } });
  } catch (error) {
    console.error('[revokeCertificate Error]:', error.message);
    return fail(res, 500, 'Could not revoke the certificate.');
  }
};

