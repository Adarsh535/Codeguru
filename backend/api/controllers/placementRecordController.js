/**
 * ============================================================================
 * CONTROLLER: HR & PLACEMENT RECORDS (placementRecordController.js)
 * ============================================================================
 * Jobs, internships and industry visits per student (module: placements).
 * Separate from the website placement posters (Placement.js / placementController).
 * Rules:
 *  - Every list / read / write is limited to the staff member's branch.
 *  - A job / internship needs a student; an industry visit needs a student or a batch.
 *  - The record's branch follows the student (or batch) it belongs to.
 *  - Every change is written to the audit log.
 */

import { PlacementRecord, Batch } from '../../models/Academic.js';
import { Student } from '../../models/Student.js';
import { recordAuditLog } from '../../services/auditService.js';
import { cleanText } from '../../utils/sanitizeInput.js';
import {
  isId, fail, scope, canSeeBranch, staffName, searchRegex, pageParams, pickBranch, istToday
} from '../../services/opsHelpers.js';

const KINDS = ['job', 'internship', 'industry_visit'];
const STATUSES = ['applied', 'interview', 'selected', 'joined', 'rejected', 'planned', 'visited'];
const VISIT_STATUSES = ['planned', 'visited'];
const DAY = 24 * 3600 * 1000;

const txt = (v, max = 200) => cleanText(String(v ?? '')).slice(0, max);

const parseDate = (v) => {
  if (v === null || v === '' || v === undefined) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d;
};

/** Validate + normalise the editable fields. `current` = existing record on edit. */
const readBody = async (req, current = null) => {
  const b = req.body || {};
  const out = {};

  const kind = b.kind !== undefined ? String(b.kind) : (current?.kind || 'job');
  if (!KINDS.includes(kind)) return { error: 'Type must be job, internship or industry visit.' };
  out.kind = kind;

  if (b.company !== undefined || !current) {
    out.company = txt(b.company, 120);
    if (out.company.length < 2) return { error: 'Company name is required.' };
  }
  if (b.role !== undefined) out.role = txt(b.role, 120);
  if (b.notes !== undefined) out.notes = txt(b.notes, 1000);

  if (b.packageLpa !== undefined) {
    const n = Number(b.packageLpa === '' || b.packageLpa === null ? 0 : b.packageLpa);
    if (!Number.isFinite(n) || n < 0 || n > 1000) return { error: 'Package must be a number between 0 and 1000 (LPA).' };
    out.packageLpa = Math.round(n * 100) / 100;
  }

  if (b.eventDate !== undefined) {
    const d = parseDate(b.eventDate);
    if (d === undefined) return { error: 'Invalid date.' };
    out.eventDate = d;
  }

  const defaultStatus = kind === 'industry_visit' ? 'planned' : 'applied';
  let status = b.status !== undefined ? String(b.status) : (current?.status || defaultStatus);
  if (current && b.kind !== undefined && b.status === undefined && kind !== current.kind) status = defaultStatus;
  if (!STATUSES.includes(status)) return { error: 'Invalid status.' };
  if (kind === 'industry_visit' && !VISIT_STATUSES.includes(status)) return { error: 'An industry visit is either planned or visited.' };
  if (kind !== 'industry_visit' && VISIT_STATUSES.includes(status)) return { error: 'Planned / visited is only for industry visits.' };
  out.status = status;

  // Who it belongs to
  const studentChanged = b.studentRef !== undefined;
  const batchChanged = b.batchId !== undefined;
  let student = null;
  let batch = null;
  const studentRef = studentChanged ? b.studentRef : current?.studentRef;
  const batchId = batchChanged ? b.batchId : current?.batchId;

  if (studentRef) {
    if (!isId(studentRef)) return { error: 'Invalid student.' };
    student = await Student.findOne({ _id: studentRef, ...scope(req) }).select('studentId name branchCode').lean();
    if (!student) return { error: 'Student not found in your branch.', status: 404 };
  }
  if (batchId) {
    if (!isId(batchId)) return { error: 'Invalid batch.' };
    batch = await Batch.findOne({ _id: batchId, ...scope(req) }).select('code name branchCode').lean();
    if (!batch) return { error: 'Batch not found in your branch.', status: 404 };
  }
  if (kind !== 'industry_visit' && !student) return { error: 'Choose the student for this job / internship.' };
  if (kind === 'industry_visit' && !student && !batch) return { error: 'Choose a batch or a student for the industry visit.' };

  out.studentRef = student?._id || null;
  out.studentId = student?.studentId || '';
  out.studentName = student?.name || '';
  out.batchId = batch?._id || null;
  out.branchCode = (student?.branchCode || batch?.branchCode || current?.branchCode || pickBranch(req, b.branchCode) || '').toUpperCase();
  if (!out.branchCode) return { error: 'Branch is required.' };
  if (!canSeeBranch(req, out.branchCode)) return { error: 'You cannot add records for another branch.', status: 403 };

  return { data: out };
};

const findInReach = (req, id) => PlacementRecord.findOne({ _id: id, ...scope(req) });

// ---------------------------------------------------------------------------
// LIST / SUMMARY
// ---------------------------------------------------------------------------

/** GET /api/placement-records?kind=&status=&q=&branch=&from=&to=&page=&limit= */
export const listPlacementRecords = async (req, res) => {
  try {
    const base = { ...scope(req) };
    const branch = String(req.query.branch || '').toUpperCase().trim();
    if (branch) {
      if (!canSeeBranch(req, branch)) return res.json({ success: true, data: [], total: 0, counts: { status: {}, kind: {} } });
      base.branchCode = branch;
    }
    const from = parseDate(req.query.from);
    const to = parseDate(req.query.to);
    if (from || to) {
      base.eventDate = {};
      if (from) base.eventDate.$gte = from;
      if (to) base.eventDate.$lte = new Date(to.getTime() + DAY - 1);
    }
    if (req.query.q) {
      const rx = searchRegex(req.query.q);
      base.$or = [{ studentName: rx }, { studentId: rx }, { company: rx }, { role: rx }];
    }

    const filter = { ...base };
    if (KINDS.includes(req.query.kind)) filter.kind = req.query.kind;
    if (STATUSES.includes(req.query.status)) filter.status = req.query.status;

    // Status counts follow the kind tab; kind counts ignore kind/status
    const statusBase = KINDS.includes(req.query.kind) ? { ...base, kind: req.query.kind } : base;
    const { page, limit, skip } = pageParams(req, 50);
    const [rows, total, byStatus, byKind] = await Promise.all([
      PlacementRecord.find(filter).sort({ eventDate: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      PlacementRecord.countDocuments(filter),
      PlacementRecord.aggregate([{ $match: statusBase }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
      PlacementRecord.aggregate([{ $match: base }, { $group: { _id: '$kind', n: { $sum: 1 } } }])
    ]);

    const batchIds = [...new Set(rows.filter((r) => r.batchId).map((r) => String(r.batchId)))];
    const batches = batchIds.length ? await Batch.find({ _id: { $in: batchIds } }).select('code name').lean() : [];
    const data = rows.map((r) => {
      const bt = r.batchId ? batches.find((x) => x._id.equals(r.batchId)) : null;
      return { ...r, batchCode: bt?.code || '', batchName: bt?.name || '' };
    });

    return res.json({
      success: true,
      data,
      total,
      page,
      limit,
      counts: {
        status: Object.fromEntries(byStatus.map((x) => [x._id, x.n])),
        kind: Object.fromEntries(byKind.map((x) => [x._id, x.n]))
      }
    });
  } catch (error) {
    console.error('[listPlacementRecords Error]:', error.message);
    return fail(res, 500, 'Could not load placement records.');
  }
};

/** GET /api/placement-records/summary */
export const placementSummary = async (req, res) => {
  try {
    const base = { ...scope(req) };
    const now = new Date();
    const soon = new Date(now.getTime() + 14 * DAY);
    const startToday = new Date(`${istToday()}T00:00:00+05:30`);
    const [placed, pkg, companies, upcoming, internships, visits] = await Promise.all([
      PlacementRecord.countDocuments({ ...base, kind: 'job', status: { $in: ['selected', 'joined'] } }),
      PlacementRecord.aggregate([
        { $match: { ...base, kind: 'job', status: { $in: ['selected', 'joined'] }, packageLpa: { $gt: 0 } } },
        { $group: { _id: null, avg: { $avg: '$packageLpa' }, max: { $max: '$packageLpa' } } }
      ]),
      PlacementRecord.distinct('company', base),
      PlacementRecord.find({ ...base, status: 'interview', eventDate: { $gte: startToday, $lte: soon } })
        .sort({ eventDate: 1 }).limit(30).lean(),
      PlacementRecord.countDocuments({ ...base, kind: 'internship', status: { $in: ['selected', 'joined'] } }),
      PlacementRecord.countDocuments({ ...base, kind: 'industry_visit' })
    ]);
    return res.json({
      success: true,
      data: {
        placed,
        internships,
        industryVisits: visits,
        avgPackage: pkg[0] ? Math.round(pkg[0].avg * 100) / 100 : 0,
        highestPackage: pkg[0]?.max || 0,
        companies: companies.filter(Boolean).length,
        upcomingInterviews: upcoming.map((r) => ({
          _id: r._id, studentName: r.studentName, studentId: r.studentId, company: r.company,
          role: r.role, eventDate: r.eventDate, kind: r.kind, branchCode: r.branchCode
        }))
      }
    });
  } catch (error) {
    console.error('[placementSummary Error]:', error.message);
    return fail(res, 500, 'Could not load the placement summary.');
  }
};

// ---------------------------------------------------------------------------
// PICKERS
// ---------------------------------------------------------------------------

/** GET /api/placement-records/meta/students?q= → top 20 students in reach */
export const placementStudentOptions = async (req, res) => {
  try {
    const filter = { ...scope(req) };
    if (req.query.q) {
      const rx = searchRegex(req.query.q);
      filter.$or = [{ name: rx }, { studentId: rx }, { phone: rx }];
    }
    const rows = await Student.find(filter).select('studentId name phone branchCode').sort({ createdAt: -1 }).limit(20).lean();
    return res.json({ success: true, data: rows });
  } catch (error) {
    console.error('[placementStudentOptions Error]:', error.message);
    return fail(res, 500, 'Could not load students.');
  }
};

/** GET /api/placement-records/meta/batches */
export const placementBatchOptions = async (req, res) => {
  try {
    const rows = await Batch.find({ ...scope(req), status: { $ne: 'cancelled' } })
      .select('code name courseName branchCode status students').sort({ createdAt: -1 }).limit(200).lean();
    return res.json({
      success: true,
      data: rows.map((b) => ({ _id: b._id, code: b.code, name: b.name, courseName: b.courseName, branchCode: b.branchCode, status: b.status, studentCount: (b.students || []).length }))
    });
  } catch (error) {
    console.error('[placementBatchOptions Error]:', error.message);
    return fail(res, 500, 'Could not load batches.');
  }
};

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------

/** GET /api/placement-records/:id */
export const getPlacementRecord = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Record not found.');
    const rec = await findInReach(req, req.params.id).lean();
    if (!rec) return fail(res, 404, 'Record not found.');
    return res.json({ success: true, data: rec });
  } catch (error) {
    console.error('[getPlacementRecord Error]:', error.message);
    return fail(res, 500, 'Could not load the record.');
  }
};

/** POST /api/placement-records */
export const createPlacementRecord = async (req, res) => {
  try {
    const { data, error, status } = await readBody(req);
    if (error) return fail(res, status || 400, error);
    const rec = await PlacementRecord.create({ ...data, addedBy: req.admin._id, addedByName: staffName(req) });
    await recordAuditLog({
      action: 'PLACEMENT_CREATE', admin: req.admin, targetType: 'PlacementRecord', targetId: rec._id,
      details: { kind: rec.kind, studentId: rec.studentId, company: rec.company, status: rec.status, branchCode: rec.branchCode }, req
    });
    return res.status(201).json({ success: true, message: 'Record added.', data: rec });
  } catch (error) {
    console.error('[createPlacementRecord Error]:', error.message);
    return fail(res, 500, 'Could not add the record.');
  }
};

/** PUT /api/placement-records/:id */
export const updatePlacementRecord = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Record not found.');
    const rec = await findInReach(req, req.params.id);
    if (!rec) return fail(res, 404, 'Record not found.');
    const { data, error, status } = await readBody(req, rec.toObject());
    if (error) return fail(res, status || 400, error);
    const before = { status: rec.status, company: rec.company, packageLpa: rec.packageLpa };
    rec.set(data);
    await rec.save();
    await recordAuditLog({
      action: 'PLACEMENT_UPDATE', admin: req.admin, targetType: 'PlacementRecord', targetId: rec._id,
      details: { before, after: { status: rec.status, company: rec.company, packageLpa: rec.packageLpa }, studentId: rec.studentId }, req
    });
    return res.json({ success: true, message: 'Record updated.', data: rec });
  } catch (error) {
    console.error('[updatePlacementRecord Error]:', error.message);
    return fail(res, 500, 'Could not update the record.');
  }
};

/** DELETE /api/placement-records/:id */
export const deletePlacementRecord = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Record not found.');
    const rec = await findInReach(req, req.params.id);
    if (!rec) return fail(res, 404, 'Record not found.');
    await rec.deleteOne();
    await recordAuditLog({
      action: 'PLACEMENT_DELETE', admin: req.admin, targetType: 'PlacementRecord', targetId: rec._id,
      details: { kind: rec.kind, studentId: rec.studentId, company: rec.company, status: rec.status }, req
    });
    return res.json({ success: true, message: 'Record deleted.' });
  } catch (error) {
    console.error('[deletePlacementRecord Error]:', error.message);
    return fail(res, 500, 'Could not delete the record.');
  }
};

// ---------------------------------------------------------------------------
// STUDENT
// ---------------------------------------------------------------------------

/** GET /api/placement-records/me → the logged-in student's own records */
export const myPlacementRecords = async (req, res) => {
  try {
    const rows = await PlacementRecord.find({ studentRef: req.student._id })
      .select('kind company role status eventDate packageLpa createdAt').sort({ eventDate: -1, createdAt: -1 }).limit(100).lean();
    return res.json({ success: true, data: rows });
  } catch (error) {
    console.error('[myPlacementRecords Error]:', error.message);
    return fail(res, 500, 'Could not load your placement records.');
  }
};
