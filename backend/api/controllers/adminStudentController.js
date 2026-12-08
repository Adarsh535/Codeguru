/**
 * ============================================================================
 * CONTROLLER: ADMIN → STUDENTS (adminStudentController.js)
 * ============================================================================
 *   GET /api/admin/students?search=&status=&branch=&page=&limit=
 *   GET /api/admin/students/:id
 *   PUT /api/admin/students/:id
 */

import mongoose from 'mongoose';
import { Student, STUDENT_STATUSES } from '../../models/Student.js';
import { Lead } from '../../models/Lead.js';
import { Enrollment } from '../../models/Enrollment.js';
import { recordAuditLog } from '../../services/auditService.js';
import { cleanText } from '../../utils/sanitizeInput.js';
import { branchFilter } from '../../services/accessService.js';
import { Batch, Admission, Attendance, Payment, Certificate, CertificateRequest, PlacementRecord, ChatMessage } from '../../models/Academic.js';
import { StudentPhoto } from '../../models/StudentPhoto.js';
import { ChatPhoto } from '../../models/ChatPhoto.js';
import { AttendanceSelfie } from '../../models/AttendanceSelfie.js';
import { LeaveRequest } from '../../models/LeaveRequest.js';
import { StudentNote } from '../../models/Teaching.js';
import { Submission } from '../../models/Submission.js';
import { isTeacherScoped, teacherStudentIds, canSeeStudent, maskPhone } from '../../services/teacherScope.js';

/** What a teacher may see about a student: no full phone, email, address, Aadhaar, fees or lead link */
const teacherView = (s, batches = []) => ({
  id: String(s._id), studentId: s.studentId || '', name: s.name, phone: maskPhone(s.phone),
  city: s.city || '', branchCode: s.branchCode || '', status: s.status, isActive: s.isActive !== false,
  batches, limited: true
});

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const listStudents = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
    const teacher = isTeacherScoped(req);
    const scope = { ...branchFilter(req.access) };
    if (teacher) scope._id = { $in: await teacherStudentIds(req) };
    const filter = { ...scope };

    const status = String(req.query.status || '');
    if (STUDENT_STATUSES.includes(status)) filter.status = status;

    const branch = String(req.query.branch || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (branch) filter.$and = [{ branchCode: branch }];

    const search = String(req.query.search || '').trim().slice(0, 60);
    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      filter.$or = teacher ? [{ name: rx }, { studentId: rx }] : [{ name: rx }, { studentId: rx }, { phone: rx }, { email: rx }];
    }

    const [items, total, counts] = await Promise.all([
      Student.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      Student.countDocuments(filter),
      Student.aggregate([{ $match: scope }, { $group: { _id: '$status', n: { $sum: 1 } } }])
    ]);

    return res.json({
      success: true,
      data: items.map((s) => (teacher ? teacherView(s) : { ...s.toPublicJSON(), isActive: s.isActive !== false, lastLoginAt: s.lastLoginAt, leadId: s.leadId || '' })),
      limited: teacher,
      total,
      page,
      pages: Math.max(1, Math.ceil(total / limit)),
      statusCounts: Object.fromEntries(counts.map((c) => [c._id || 'registered', c.n]))
    });
  } catch (error) {
    console.error('[listStudents Error]:', error.message);
    return res.status(500).json({ success: false, message: 'Failed to load students' });
  }
};

export const getStudent = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid student id' });
    }
    const student = await Student.findOne({ _id: req.params.id, ...branchFilter(req.access) });
    if (!student) return res.status(404).json({ success: false, message: 'Student not found' });
    if (isTeacherScoped(req)) {
      if (!(await canSeeStudent(req, student._id))) return res.status(404).json({ success: false, message: 'Student not found' });
      const batches = await Batch.find({ teacherId: req.admin._id, students: student._id }).select('code name courseName').lean();
      return res.json({ success: true, data: teacherView(student, batches.map((b) => ({ id: b._id, code: b.code, name: b.name, courseName: b.courseName }))) });
    }

    const [leads, enrollments] = await Promise.all([
      Lead.find({ phone: student.phone }).sort({ createdAt: -1 }).limit(20).lean(),
      Enrollment.find({ $or: [{ studentId: student._id.toString() }, { studentPhone: student.phone }] }).sort({ createdAt: -1 }).lean()
    ]);

    return res.json({
      success: true,
      data: {
        ...student.toPublicJSON(),
        aadhaarLast4: student.aadhaarLast4 || '',
        isActive: student.isActive !== false,
        leadId: student.leadId || '',
        phoneVerifiedAt: student.phoneVerifiedAt,
        lastLoginAt: student.lastLoginAt,
        leads,
        enrollments
      }
    });
  } catch (error) {
    console.error('[getStudent Error]:', error.message);
    return res.status(500).json({ success: false, message: 'Failed to load student' });
  }
};

const EDITABLE_TEXT = ['name', 'legalName', 'address', 'city', 'state'];

export const updateStudent = async (req, res) => {
  try {
    if (isTeacherScoped(req)) return res.status(403).json({ success: false, message: 'Teachers cannot edit student details' });
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid student id' });
    }
    const student = await Student.findOne({ _id: req.params.id, ...branchFilter(req.access) });
    if (!student) return res.status(404).json({ success: false, message: 'Student not found' });

    const body = req.body || {};
    const changes = {};
    const set = (field, value) => {
      if (String(student[field] ?? '') !== String(value ?? '')) {
        changes[field] = { from: student[field] ?? null, to: value };
        student[field] = value;
      }
    };

    for (const field of EDITABLE_TEXT) {
      if (body[field] !== undefined) set(field, cleanText(String(body[field])).slice(0, 200));
    }
    if (body.email !== undefined) {
      const email = String(body.email).toLowerCase().trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ success: false, message: 'Invalid email' });
      }
      set('email', email);
    }
    if (body.aadhaarLast4 !== undefined) {
      const last4 = String(body.aadhaarLast4).replace(/[^0-9]/g, '');
      if (last4 && last4.length !== 4) {
        return res.status(400).json({ success: false, message: 'Enter only the last 4 digits of Aadhaar' });
      }
      set('aadhaarLast4', last4);
    }
    if (body.status !== undefined) {
      if (!STUDENT_STATUSES.includes(body.status)) {
        return res.status(400).json({ success: false, message: 'Invalid status' });
      }
      set('status', body.status);
    }
    if (body.accessValidTill !== undefined) {
      const date = body.accessValidTill ? new Date(body.accessValidTill) : null;
      if (date && Number.isNaN(date.getTime())) {
        return res.status(400).json({ success: false, message: 'Invalid access date' });
      }
      // catches typos like 2004 / 20266 (the date shows on the student ID card)
      if (date && (date.getUTCFullYear() < 2020 || date.getUTCFullYear() > 2100)) {
        return res.status(400).json({ success: false, message: 'Access date looks wrong. Please check the year.' });
      }
      if (String(student.accessValidTill?.toISOString() ?? '') !== String(date?.toISOString() ?? '')) {
        changes.accessValidTill = { from: student.accessValidTill, to: date };
        student.accessValidTill = date;
      }
    }
    if (body.isActive !== undefined) {
      const active = Boolean(body.isActive);
      if ((student.isActive !== false) !== active) {
        changes.isActive = { from: student.isActive !== false, to: active };
        student.isActive = active;
        // Deactivation logs the student out everywhere
        if (!active) student.tokenVersion = (student.tokenVersion || 0) + 1;
      }
    }

    if (!Object.keys(changes).length) {
      return res.json({ success: true, message: 'No changes', data: student.toPublicJSON() });
    }

    await student.save();
    await recordAuditLog({
      action: 'STUDENT_UPDATE',
      targetType: 'Student',
      targetId: student.studentId || student._id,
      details: changes,
      req
    });

    return res.json({ success: true, message: 'Student updated', data: { ...student.toPublicJSON(), isActive: student.isActive !== false, aadhaarLast4: student.aadhaarLast4 || '' } });
  } catch (error) {
    console.error('[updateStudent Error]:', error.message);
    return res.status(500).json({ success: false, message: 'Failed to update student' });
  }
};

/**
 * DELETE /api/admin/students/:id
 * Refused once the student has any real history (enrollment, admission, a
 * payment, a certificate or a placement record) — untick "Account active"
 * instead so fees/certificates/placements keep a valid owner. Safe otherwise
 * (e.g. a "Registered" visitor who never admitted): removes the lightweight
 * records that hang off the student too (photo, chat, attendance, leave,
 * notes, submissions) so nothing is left pointing at a deleted student.
 */
export const deleteStudent = async (req, res) => {
  try {
    if (isTeacherScoped(req)) return res.status(403).json({ success: false, message: 'Teachers cannot delete students' });
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid student id' });
    }
    const student = await Student.findOne({ _id: req.params.id, ...branchFilter(req.access) });
    if (!student) return res.status(404).json({ success: false, message: 'Student not found' });

    const [enrollments, admissions, payments, certificates, placements] = await Promise.all([
      Enrollment.countDocuments({ studentId: student._id.toString() }),
      Admission.countDocuments({ studentRef: student._id }),
      Payment.countDocuments({ studentRef: student._id }),
      Certificate.countDocuments({ studentRef: student._id }),
      PlacementRecord.countDocuments({ studentRef: student._id })
    ]);
    const blockers = [];
    if (enrollments) blockers.push(`${enrollments} enrollment(s)`);
    if (admissions) blockers.push(`${admissions} admission record(s)`);
    if (payments) blockers.push(`${payments} payment(s)`);
    if (certificates) blockers.push(`${certificates} certificate(s)`);
    if (placements) blockers.push(`${placements} placement record(s)`);
    if (blockers.length) {
      return res.status(400).json({ success: false, message: `This student has ${blockers.join(', ')}. Untick "Account active" instead of deleting — deleting would orphan that history.` });
    }

    const ref = { studentRef: student._id };
    await Promise.all([
      StudentPhoto.deleteOne(ref),
      ChatPhoto.deleteMany(ref),
      AttendanceSelfie.deleteMany(ref),
      ChatMessage.deleteMany(ref),
      Attendance.deleteMany(ref),
      CertificateRequest.deleteMany(ref),
      LeaveRequest.deleteMany(ref),
      StudentNote.deleteMany(ref),
      Submission.deleteMany({ studentId: student._id }),
      Batch.updateMany({ students: student._id }, { $pull: { students: student._id } })
    ]);
    await student.deleteOne();

    await recordAuditLog({
      action: 'STUDENT_DELETE',
      targetType: 'Student',
      targetId: student.studentId || student._id,
      details: { name: student.name, phone: student.phone },
      req
    });
    return res.json({ success: true, message: `${student.name} has been deleted.` });
  } catch (error) {
    console.error('[deleteStudent Error]:', error.message);
    return res.status(500).json({ success: false, message: 'Failed to delete student' });
  }
};
