/**
 * ============================================================================
 * CONTROLLER: STUDENT PORTAL (portalController.js)        → /api/portal
 * ============================================================================
 * Everything a student sees on "My Batch" in one call, built from the real
 * portal records (Admission, Payment, Batch, Attendance, Assessment,
 * Certificate). The full portal (ID card, syllabus, results…) opens once an
 * admission is approved; before that the student sees where they stand.
 *   GET  /me                    → summary
 *   GET  /me/photo              → own ID-card photo
 *   PUT  /me/photo { photo }    → set / change the photo (data URL, ≤ 60 KB)
 *   GET  /me/certificates/:id   → printable certificate data (own, issued)
 */

import { Admission, Payment, Batch, BatchTopic, Attendance, Certificate, CertificateRequest, PlacementRecord } from '../../models/Academic.js';
import { Assessment } from '../../models/Teaching.js';
import { Course } from '../../models/Course.js';
import { Branch } from '../../models/Branch.js';
import { Admin } from '../../models/Admin.js';
import { StudentPhoto } from '../../models/StudentPhoto.js';
import { StaffIdCard } from '../../models/StaffIdCard.js';
import { Student } from '../../models/Student.js';
import { Lead } from '../../models/Lead.js';
import { isId, fail, istToday, canSeeBranch } from '../../services/opsHelpers.js';
import { canSeeStudent } from '../../services/teacherScope.js';
import { branchFilter } from '../../services/accessService.js';
import { feeState } from './financeController.js';
import { percentFrom } from './attendanceController.js';
import { idCardKey, checkIdCardKey } from '../../services/idCardKey.js';

const PHOTO_MIN = 3 * 1024;
const PHOTO_MAX = 60 * 1024;
const dayKey = (d) => (d ? new Date(new Date(d).getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10) : '');
const addMonths = (date, months) => {
  const d = new Date(date);
  d.setMonth(d.getMonth() + Number(months || 0));
  return d;
};
const escRx = (s) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const branchInfo = (b, code) => ({
  code: b?.code || code || '',
  title: b?.title || 'Code Guru',
  address: [b?.address, b?.city].filter(Boolean).join(', '),
  city: b?.city || '',
  phone: String(b?.phone || '').split(',')[0].trim(),
  email: b?.email || ''
});

/** Batch progress by calendar: share of days gone between start and end */
const batchProgress = (b, today) => {
  if (b.status === 'completed') return 100;
  const s = dayKey(b.startDate);
  const e = dayKey(b.endDate);
  if (!s || !e || e <= s) return null;
  if (today <= s) return 0;
  if (today >= e) return 100;
  const span = new Date(`${e}T00:00:00Z`) - new Date(`${s}T00:00:00Z`);
  return Math.round(((new Date(`${today}T00:00:00Z`) - new Date(`${s}T00:00:00Z`)) / span) * 100);
};

// ---------------------------------------------------------------------------
// GET /api/portal/me
// ---------------------------------------------------------------------------
export const getPortal = async (req, res) => {
  try {
    const st = req.student;
    const me = st._id;
    const today = istToday();

    const [admissions, batches, branchDoc, photo] = await Promise.all([
      Admission.find({ studentRef: me, status: { $in: ['pending', 'approved', 'completed'] } }).sort({ createdAt: -1 }).lean(),
      Batch.find({ students: me, status: { $ne: 'cancelled' } }).sort({ startDate: -1, createdAt: -1 }).lean(),
      st.branchCode ? Branch.findOne({ code: st.branchCode }).lean() : null,
      StudentPhoto.findOne({ studentRef: me }).select('locked updatedAt').lean()
    ]);
    const approved = admissions.filter((a) => a.status === 'approved' || a.status === 'completed');
    const pending = admissions.filter((a) => a.status === 'pending');
    const unlocked = approved.length > 0;

    const base = {
      student: {
        studentId: st.studentId || '',
        name: st.name,
        legalName: st.legalName || '',
        phone: st.phone,
        email: st.email || '',
        city: st.city || '',
        status: st.status,
        accessValidTill: st.accessValidTill || null,
        hasPhoto: Boolean(photo),
        photoLocked: Boolean(photo?.locked),
        photoUpdatedAt: photo?.updatedAt || null
      },
      branch: branchInfo(branchDoc, st.branchCode),
      unlocked,
      pendingAdmissions: pending.map((a) => ({ admissionNo: a.admissionNo, courseName: a.courseName, createdAt: a.createdAt }))
    };
    if (!unlocked) return res.json({ success: true, data: base });

    // ---- fees
    const paidRows = await Payment.aggregate([
      { $match: { admissionId: { $in: approved.map((a) => a._id) }, status: 'valid' } },
      { $group: { _id: '$admissionId', paid: { $sum: '$amount' } } }
    ]);
    const paidOf = new Map(paidRows.map((r) => [String(r._id), r.paid]));
    const receipts = await Payment.find({ studentRef: me, status: 'valid' })
      .select('receiptNo courseName amount mode paidOn admissionId gstRate').sort({ paidOn: -1 }).lean();

    // ---- batches: teacher, topics, attendance
    const batchIds = batches.map((b) => b._id);
    const teacherIds = batches.map((b) => b.teacherId).filter(Boolean);
    const [topics, att, teachers, results, certs, certRequests, placements] = await Promise.all([
      BatchTopic.find({ batchId: { $in: batchIds } }).sort({ date: -1, createdAt: -1 }).limit(200).lean(),
      Attendance.find({ studentRef: me, batchId: { $in: batchIds } }).select('batchId date status auditStatus auditNote source').sort({ date: -1 }).lean(),
      Admin.find({ _id: { $in: teacherIds } }).select('name').lean(),
      Assessment.find({ published: true, batchId: { $in: batchIds } }).sort({ date: -1 }).limit(100).lean(),
      Certificate.find({ studentRef: me, status: 'issued' }).sort({ issueDate: -1 }).lean(),
      CertificateRequest.find({ studentRef: me }).sort({ createdAt: -1 }).lean(),
      PlacementRecord.find({ studentRef: me }).select('kind company role status eventDate packageLpa').sort({ eventDate: -1 }).limit(50).lean()
    ]);
    const teacherName = new Map(teachers.map((t) => [String(t._id), t.name]));
    const certByAdmission = new Map(certs.filter((c) => c.admissionId).map((c) => [String(c.admissionId), c]));
    // latest request per admission (list is newest-first, so the first match wins)
    const requestByAdmission = new Map();
    for (const r of certRequests) {
      const key = String(r.admissionId);
      if (!requestByAdmission.has(key)) requestByAdmission.set(key, r);
    }

    const batchView = batches.map((b) => {
      const mine = att.filter((r) => String(r.batchId) === String(b._id));
      const counted = { present: 0, late: 0, absent: 0, leave: 0 };
      for (const r of mine) if (r.auditStatus === 'approved' && r.status in counted) counted[r.status] += 1;
      const bt = topics.filter((t) => String(t.batchId) === String(b._id));
      return {
        id: b._id,
        code: b.code,
        name: b.name,
        courseName: b.courseName,
        teacherName: teacherName.get(String(b.teacherId)) || b.teacherName || '',
        days: b.days || [],
        startTime: b.startTime,
        endTime: b.endTime,
        startDate: b.startDate,
        endDate: b.endDate,
        status: b.status,
        progress: batchProgress(b, today),
        topicsCount: bt.length,
        topics: bt.slice(0, 60).map((t) => ({ id: t._id, date: t.date, title: t.title, details: t.details || '', homework: t.homework || '', by: t.addedByName || '' })),
        attendance: { ...counted, percent: percentFrom(counted) },
        records: mine.slice(0, 120).map((r) => ({
          date: r.date,
          status: r.auditStatus === 'approved' ? r.status : null,
          auditStatus: r.auditStatus,
          note: r.auditStatus === 'query' || r.auditStatus === 'rejected' ? r.auditNote || '' : ''
        }))
      };
    });

    // ---- syllabus from the course catalogue (matched by course name)
    const courseNames = [...new Set([...approved.map((a) => a.courseName), ...batches.map((b) => b.courseName)])];
    const courses = courseNames.length
      ? await Course.find({ title: { $in: courseNames.map((n) => new RegExp(`^${escRx(n)}$`, 'i')) } })
        .select('title duration level technologies syllabusModules projectsList whatYouWillLearn').lean()
      : [];
    const courseOf = (name) => courses.find((c) => c.title.toLowerCase() === String(name || '').toLowerCase());

    const admissionView = approved.map((a) => {
      const fee = feeState(a, paidOf.get(String(a._id)) || 0, today);
      const batch = batchView.find((b) => String(b.id) === String(a.batchId)) || batchView.find((b) => b.courseName === a.courseName) || null;
      const c = courseOf(a.courseName);
      const issuedCert = certByAdmission.get(String(a._id));
      const request = requestByAdmission.get(String(a._id));
      const certificate = issuedCert
        ? { status: 'issued', id: issuedCert._id, certNo: issuedCert.certNo }
        : request
          ? { status: request.status, requestId: request._id, rejectReason: request.status === 'rejected' ? request.rejectReason : '' }
          : { status: 'none' };
      return {
        id: a._id,
        admissionNo: a.admissionNo,
        courseName: a.courseName,
        status: a.status,
        approvedAt: a.approvedAt,
        durationMonths: a.durationMonths || 0,
        isFree: Boolean(a.isFree),
        batchId: batch?.id || null,
        fee,
        certificate,
        course: c ? {
          duration: c.duration,
          level: c.level,
          technologies: c.technologies || [],
          modules: (c.syllabusModules || []).map((m) => ({ title: m.title || '', desc: m.desc || '' })),
          projects: (c.projectsList || []).map((p) => ({ name: p.name || '', tech: p.tech || '', desc: p.desc || '' })),
          learn: c.whatYouWillLearn || []
        } : null
      };
    });

    // ---- ID card validity: access date → batch end → approval + duration → 1 year
    const first = admissionView[0];
    const firstBatch = batchView.find((b) => String(b.id) === String(first.batchId));
    const validTill = st.accessValidTill
      || firstBatch?.endDate
      || (first.durationMonths ? addMonths(first.approvedAt || Date.now(), first.durationMonths) : addMonths(first.approvedAt || Date.now(), 12));

    const resultView = results.map((a) => {
      const m = (a.marks || []).find((x) => String(x.studentRef) === String(me));
      const scored = (a.marks || []).filter((x) => !x.absent && typeof x.score === 'number');
      return {
        id: a._id,
        title: a.title,
        kind: a.kind,
        date: a.date,
        maxMarks: a.maxMarks,
        batchCode: batches.find((b) => String(b._id) === String(a.batchId))?.code || '',
        score: m?.score ?? null,
        absent: Boolean(m?.absent),
        remark: m?.remark || '',
        average: scored.length ? Math.round((scored.reduce((s, x) => s + x.score, 0) / scored.length) * 10) / 10 : null,
        highest: scored.length ? Math.max(...scored.map((x) => x.score)) : null
      };
    });

    return res.json({
      success: true,
      data: {
        ...base,
        today,
        admissions: admissionView,
        batches: batchView,
        fees: {
          total: admissionView.reduce((s, a) => s + a.fee.fee, 0),
          paid: admissionView.reduce((s, a) => s + a.fee.paid, 0),
          balance: admissionView.reduce((s, a) => s + a.fee.balance, 0),
          overdue: admissionView.reduce((s, a) => s + a.fee.overdue, 0),
          receipts: receipts.map((r) => ({ id: r._id, receiptNo: r.receiptNo, courseName: r.courseName, amount: r.amount, mode: r.mode, paidOn: r.paidOn, gst: Number(r.gstRate) > 0 }))
        },
        results: resultView,
        certificates: certs.map((c) => ({ id: c._id, certNo: c.certNo, courseName: c.courseName, batchCode: c.batchCode, issueDate: c.issueDate, grade: c.grade || '', attendancePct: c.attendancePct || 0 })),
        placements,
        idCard: {
          studentId: st.studentId || '',
          name: st.legalName || st.name,
          courseName: first.courseName,
          batchCode: firstBatch?.code || '',
          admissionNo: first.admissionNo,
          issuedOn: first.approvedAt,
          validTill,
          verifyKey: st.studentId ? idCardKey(st.studentId) : ''
        }
      }
    });
  } catch (error) {
    console.error('[getPortal Error]:', error.message);
    return fail(res, 500, 'Could not load your portal.');
  }
};

// ---------------------------------------------------------------------------
// Photo
// ---------------------------------------------------------------------------
export const getMyPhoto = async (req, res) => {
  try {
    const p = await StudentPhoto.findOne({ studentRef: req.student._id }).lean();
    if (!p) return fail(res, 404, 'No photo yet.');
    res.set('Content-Type', p.mime || 'image/jpeg');
    res.set('Cache-Control', 'private, no-cache');
    res.set('X-Content-Type-Options', 'nosniff');
    return res.send(Buffer.from(p.data.buffer || p.data));
  } catch (error) {
    console.error('[getMyPhoto Error]:', error.message);
    return fail(res, 500, 'Could not load the photo.');
  }
};

export const setMyPhoto = async (req, res) => {
  try {
    const m = /^data:(image\/jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body?.photo || ''));
    if (!m) return fail(res, 400, 'Please choose a clear photo (JPG).');
    const buf = Buffer.from(m[2], 'base64');
    if (buf[0] !== 0xff || buf[1] !== 0xd8) return fail(res, 400, 'That is not a valid photo.');
    if (buf.length < PHOTO_MIN) return fail(res, 400, 'The photo is too small or blank. Please choose another.');
    if (buf.length > PHOTO_MAX) return fail(res, 400, 'The photo is too large. Please choose another.');
    // No admission required to set this — a student can add their photo as soon as they log in
    // (shown on the welcome screen before admission); it becomes their ID-card photo once admitted.
    const existing = await StudentPhoto.findOne({ studentRef: req.student._id }).select('locked').lean();
    if (existing?.locked) return fail(res, 403, 'Your photo is locked by the institute. Ask the office to change it.');
    await StudentPhoto.updateOne(
      { studentRef: req.student._id },
      { $set: { mime: m[1], data: buf } },
      { upsert: true }
    );
    return res.json({ success: true, message: 'Photo saved. It will show on your ID card.' });
  } catch (error) {
    console.error('[setMyPhoto Error]:', error.message);
    return fail(res, 500, 'Could not save the photo.');
  }
};

// ---------------------------------------------------------------------------
// GET /api/portal/me/certificates/:id → data for the printable certificate
// ---------------------------------------------------------------------------
export const getMyCertificate = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Certificate not found.');
    const c = await Certificate.findOne({ _id: req.params.id, studentRef: req.student._id, status: 'issued' }).lean();
    if (!c) return fail(res, 404, 'Certificate not found.');
    const [branch, admission] = await Promise.all([
      c.branchCode ? Branch.findOne({ code: c.branchCode }).lean() : null,
      c.admissionId ? Admission.findById(c.admissionId).select('durationMonths approvedAt').lean() : null
    ]);
    return res.json({
      success: true,
      data: {
        certNo: c.certNo,
        studentName: c.studentName,
        studentId: c.studentId || '',
        courseName: c.courseName,
        batchCode: c.batchCode || '',
        issueDate: c.issueDate,
        grade: c.grade || '',
        attendancePct: c.attendancePct || 0,
        durationMonths: admission?.durationMonths || 0,
        from: admission?.approvedAt || null,
        branch: branchInfo(branch, c.branchCode)
      }
    });
  } catch (error) {
    console.error('[getMyCertificate Error]:', error.message);
    return fail(res, 500, 'Could not load the certificate.');
  }
};

// ---------------------------------------------------------------------------
// Staff: see / lock a student's ID-card photo   (/api/admin/students/:id/photo)
// ---------------------------------------------------------------------------
const staffStudent = async (req) => {
  if (!isId(req.params.id)) return null;
  const s = await Student.findById(req.params.id).select('branchCode').lean();
  if (!s || !canSeeBranch(req, s.branchCode)) return null;
  if (!(await canSeeStudent(req, s._id))) return null;
  return s;
};

export const getStudentPhotoAdmin = async (req, res) => {
  try {
    const s = await staffStudent(req);
    if (!s) return fail(res, 404, 'Student not found.');
    const p = await StudentPhoto.findOne({ studentRef: s._id }).lean();
    if (!p) return fail(res, 404, 'No photo yet.');
    res.set('Content-Type', p.mime || 'image/jpeg');
    res.set('Cache-Control', 'private, no-cache');
    res.set('X-Photo-Locked', p.locked ? '1' : '0');
    return res.send(Buffer.from(p.data.buffer || p.data));
  } catch (error) {
    console.error('[getStudentPhotoAdmin Error]:', error.message);
    return fail(res, 500, 'Could not load the photo.');
  }
};

// ---------------------------------------------------------------------------
// Staff: a lead's photo, once the visitor has registered and added one.
// A lead only gets its studentId code (CG-AYD-xxxx) once admission is
// approved — long after the photo is useful to a counsellor — so this looks
// the student up by phone number instead, same as the Students page already
// does to show a student's past leads (adminStudentController.js).
//   (/api/leads/:id/photo)
// ---------------------------------------------------------------------------
export const getLeadPhotoAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    const query = { ...(isId(id) ? { _id: id } : { leadId: id }), ...branchFilter(req.access) };
    const lead = await Lead.findOne(query).select('phone').lean();
    if (!lead?.phone) return fail(res, 404, 'No photo yet.');
    const student = await Student.findOne({ phone: lead.phone }).select('_id').lean();
    if (!student) return fail(res, 404, 'No photo yet.');
    const p = await StudentPhoto.findOne({ studentRef: student._id }).lean();
    if (!p) return fail(res, 404, 'No photo yet.');
    res.set('Content-Type', p.mime || 'image/jpeg');
    res.set('Cache-Control', 'private, no-cache');
    return res.send(Buffer.from(p.data.buffer || p.data));
  } catch (error) {
    console.error('[getLeadPhotoAdmin Error]:', error.message);
    return fail(res, 500, 'Could not load the photo.');
  }
};

/** PUT { locked: true|false } — lock a checked photo, or unlock / remove it */
export const setStudentPhotoLock = async (req, res) => {
  try {
    const s = await staffStudent(req);
    if (!s) return fail(res, 404, 'Student not found.');
    if (req.body?.remove) {
      await StudentPhoto.deleteOne({ studentRef: s._id });
      return res.json({ success: true, message: 'Photo removed. The student can add a new one.' });
    }
    const r = await StudentPhoto.updateOne({ studentRef: s._id }, { $set: { locked: Boolean(req.body?.locked) } });
    if (!r.matchedCount) return fail(res, 404, 'No photo yet.');
    return res.json({ success: true, message: req.body?.locked ? 'Photo locked.' : 'Photo unlocked. The student can change it.' });
  } catch (error) {
    console.error('[setStudentPhotoLock Error]:', error.message);
    return fail(res, 500, 'Could not update the photo.');
  }
};

// ---------------------------------------------------------------------------
// PUBLIC: ID CARD CHECK (QR on the card) GET /api/portal/verify-id/:studentId?k=
// Needs the key printed in the QR, so student IDs cannot be guessed to list students.
// Shows only: name, student ID, course, batch, branch, valid till, active or not.
// ---------------------------------------------------------------------------
export const verifyIdCard = async (req, res) => {
  try {
    const studentId = String(req.params.studentId || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);
    if (!studentId || !checkIdCardKey(studentId, req.query.k)) {
      return res.status(404).json({ success: false, message: 'This ID card could not be verified.' });
    }
    // Staff ID card (card numbers start with STF-): same QR check, staff details
    if (studentId.startsWith('STF-')) {
      const sc = await StaffIdCard.findOne({ cardNo: studentId }).select('name designation branchCode status validTill adminRef').lean();
      if (!sc || !['approved', 'revoked'].includes(sc.status)) return res.status(404).json({ success: false, message: 'This ID card could not be verified.' });
      const staff = await Admin.findById(sc.adminRef).select('isActive').lean();
      const branch = sc.branchCode ? await Branch.findOne({ code: sc.branchCode }).select('title city -_id').lean() : null;
      const inDate = !sc.validTill || new Date(sc.validTill).toISOString().slice(0, 10) >= istToday();
      const active = sc.status === 'approved' && staff && staff.isActive !== false;
      return res.json({
        success: true,
        data: {
          kind: 'staff',
          valid: Boolean(active && inDate),
          name: sc.name,
          studentId: studentId,
          courseName: sc.designation || 'Staff',
          batchCode: '',
          branch: branch ? { title: branch.title, city: branch.city || '' } : null,
          validTill: sc.validTill || null,
          reason: active ? (inDate ? '' : 'Card validity has ended') : 'This staff card is no longer active'
        }
      });
    }
    const st = await Student.findOne({ studentId }).select('name legalName studentId branchCode isActive status accessValidTill').lean();
    if (!st) return res.status(404).json({ success: false, message: 'This ID card could not be verified.' });
    const adm = await Admission.findOne({ studentRef: st._id, status: 'approved' }).sort({ approvedAt: 1 })
      .select('courseName batchId approvedAt durationMonths branchCode').lean();
    const batch = adm?.batchId ? await Batch.findById(adm.batchId).select('code endDate').lean() : null;
    const validTill = st.accessValidTill || batch?.endDate
      || (adm ? addMonths(adm.approvedAt || Date.now(), adm.durationMonths || 12) : null);
    const branchCode = adm?.branchCode || st.branchCode || '';
    const branch = branchCode ? await Branch.findOne({ code: branchCode }).select('title city -_id').lean() : null;
    const today = istToday();
    const valid = st.isActive !== false && !['dropped'].includes(st.status) && Boolean(adm)
      && (!validTill || new Date(validTill).toISOString().slice(0, 10) >= today);
    return res.json({
      success: true,
      data: {
        valid,
        name: st.legalName || st.name,
        studentId: st.studentId,
        courseName: adm?.courseName || '',
        batchCode: batch?.code || '',
        branch: branch ? { title: branch.title, city: branch.city || '' } : null,
        validTill: validTill || null,
        reason: valid ? '' : (!adm ? 'No approved admission' : st.isActive === false || st.status === 'dropped' ? 'Student is no longer active' : 'Card validity has ended')
      }
    });
  } catch (error) {
    console.error('[verifyIdCard Error]:', error.message);
    return res.status(500).json({ success: false, message: 'Could not check this ID card.' });
  }
};
