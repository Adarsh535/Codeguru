/**
 * ============================================================================
 * CONTROLLER: ID CARDS (idCardController.js)
 * ============================================================================
 * STAFF CARD (request → approval)
 *   GET  /api/admin/id-card/me          my card (any status) + defaults for the form
 *   GET  /api/admin/id-card/me/photo    my card photo
 *   POST /api/admin/id-card/me          apply / re-apply (details + photo) → pending
 *
 * MASTER ADMIN
 *   GET  /api/admin/id-cards            staff requests and cards (?status=&q=)
 *   GET  /api/admin/id-cards/:id        one staff card (for preview / print)
 *   GET  /api/admin/id-cards/:id/photo
 *   POST /api/admin/id-cards/:id/approve   { validTill?, designation? } → card number, valid till
 *   POST /api/admin/id-cards/:id/reject    { reason }
 *   POST /api/admin/id-cards/:id/revoke    { reason }
 *
 * STUDENT CARD (made from the approved admission, same data as the student portal)
 *   GET  /api/admin/id-cards/students        students with an approved admission (?q=)
 *   GET  /api/admin/id-cards/students/:id    one student's card data
 *
 * The QR on a staff card opens the same public check as a student card
 * (/verify-id/<cardNo>?k=<key>); staff card numbers start with STF-.
 */
import { StaffIdCard } from '../../models/StaffIdCard.js';
import { Admin } from '../../models/Admin.js';
import { Student } from '../../models/Student.js';
import { StudentPhoto } from '../../models/StudentPhoto.js';
import { Admission, Batch } from '../../models/Academic.js';
import { Branch } from '../../models/Branch.js';
import { isId, fail, nextSeq, pad, scope, canSeeBranch, searchRegex, istToday } from '../../services/opsHelpers.js';
import { can } from '../../services/accessService.js';
import { getDefaultBranchCode } from '../../services/studentIdService.js';
import { canSeeStudent } from '../../services/teacherScope.js';
import { idCardKey } from '../../services/idCardKey.js';
import { recordAuditLog } from '../../services/auditService.js';
import { broadcastRealtimeEvent } from '../../services/realtimeService.js';
import { siteUrl } from '../../services/messagingService.js';
import { cleanText } from '../../utils/sanitizeInput.js';

const PHOTO_MIN = 3 * 1024;
const PHOTO_MAX = 60 * 1024;
const BLOOD_GROUPS = ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const text = (v, max = 120) => cleanText(String(v ?? '')).trim().slice(0, max);
const cleanPhone = (v) => String(v || '').replace(/[^0-9]/g, '').slice(-10);
const addMonths = (date, months) => { const d = new Date(date); d.setMonth(d.getMonth() + Number(months || 0)); return d; };
const isOwner = (req) => Boolean(req.access?.isOwner);

const branchInfo = (b, code) => ({
  code: b?.code || code || '',
  title: b?.title || 'Code Guru',
  address: [b?.address, b?.city].filter(Boolean).join(', '),
  phone: String(b?.phone || '').split(',')[0].trim(),
  email: b?.email || ''
});
const loadBranch = async (code) => branchInfo(code ? await Branch.findOne({ code: String(code).toUpperCase() }).lean() : null, code);

/** Card as the admin app sees it. The QR key only once the card is approved. */
const publicCard = (c) => (c ? {
  id: c._id,
  adminRef: c.adminRef,
  status: c.status,
  cardNo: c.cardNo || '',
  branchCode: c.branchCode || '',
  name: c.name,
  designation: c.designation || '',
  phone: c.phone || '',
  email: c.email || '',
  bloodGroup: c.bloodGroup || '',
  emergencyContact: c.emergencyContact || '',
  address: c.address || '',
  hasPhoto: Boolean(c.photo?.data?.length || c.hasPhoto),
  requestedAt: c.requestedAt,
  decidedAt: c.decidedAt,
  decidedByName: c.decidedByName || '',
  rejectReason: c.rejectReason || '',
  issuedOn: c.issuedOn,
  validTill: c.validTill,
  verifyKey: c.status === 'approved' && c.cardNo ? idCardKey(c.cardNo) : ''
} : null);

/** A JPEG data URL from the form → Buffer, or { error } */
const readPhoto = (raw) => {
  const m = /^data:(image\/jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(raw || ''));
  if (!m) return { error: 'Please choose a clear photo (JPG).' };
  const buf = Buffer.from(m[2], 'base64');
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return { error: 'That is not a valid photo.' };
  if (buf.length < PHOTO_MIN) return { error: 'The photo is too small or blank. Please choose another.' };
  if (buf.length > PHOTO_MAX) return { error: 'The photo is too large. Please choose another.' };
  return { buf, mime: m[1] };
};

const sendPhoto = (res, card) => {
  if (!card?.photo?.data?.length) return fail(res, 404, 'No photo yet.');
  res.set('Content-Type', card.photo.mime || 'image/jpeg');
  res.set('Cache-Control', 'private, no-cache');
  res.set('X-Content-Type-Options', 'nosniff');
  return res.send(Buffer.from(card.photo.data.buffer || card.photo.data));
};

const NO_PHOTO = '-photo.data';

// ---------------------------------------------------------------------------
// STAFF: my card
// ---------------------------------------------------------------------------
export const getMyIdCard = async (req, res) => {
  try {
    const card = await StaffIdCard.findOne({ adminRef: req.admin._id }).lean();
    const branchCode = card?.branchCode || req.admin.branchCode || getDefaultBranchCode();
    return res.json({
      success: true,
      data: {
        card: publicCard(card),
        defaults: {
          name: req.admin.name || '',
          designation: req.access?.roleName && !/\(old\)|No role/.test(req.access.roleName) ? req.access.roleName : '',
          phone: cleanPhone(req.admin.phone),
          email: req.admin.email || ''
        },
        branch: await loadBranch(branchCode),
        siteUrl: siteUrl()
      }
    });
  } catch (error) {
    console.error('[getMyIdCard Error]:', error.message);
    return fail(res, 500, 'Could not load your ID card.');
  }
};

export const getMyIdCardPhoto = async (req, res) => {
  try {
    return sendPhoto(res, await StaffIdCard.findOne({ adminRef: req.admin._id }).select('photo').lean());
  } catch (error) {
    console.error('[getMyIdCardPhoto Error]:', error.message);
    return fail(res, 500, 'Could not load the photo.');
  }
};

export const applyMyIdCard = async (req, res) => {
  try {
    const body = req.body || {};
    const existing = await StaffIdCard.findOne({ adminRef: req.admin._id }).select('status photo.mime cardNo').lean();
    if (existing?.status === 'approved') {
      return fail(res, 409, 'Your ID card is already approved. Ask the Master Admin to revoke it if you need a new one.');
    }

    const name = text(body.name, 80);
    if (name.length < 2) return fail(res, 400, 'Enter your full name as it should print on the card.');
    const designation = text(body.designation, 60);
    if (designation.length < 2) return fail(res, 400, 'Enter your designation (for example Counsellor, Trainer).');
    const phone = cleanPhone(body.phone);
    if (!/^[6-9]\d{9}$/.test(phone)) return fail(res, 400, 'Enter a valid 10-digit mobile number.');
    const bloodGroup = String(body.bloodGroup || '').toUpperCase().trim();
    if (!BLOOD_GROUPS.includes(bloodGroup)) return fail(res, 400, 'Choose a valid blood group.');
    const emergencyContact = text(body.emergencyContact, 80);
    const address = text(body.address, 200);

    const set = {
      name, designation, phone, bloodGroup, emergencyContact, address,
      email: req.admin.email || '',
      branchCode: req.admin.branchCode || getDefaultBranchCode(),
      status: 'pending',
      requestedAt: new Date(),
      rejectReason: '', decidedAt: null, decidedBy: null, decidedByName: ''
    };
    if (body.photo) {
      const p = readPhoto(body.photo);
      if (p.error) return fail(res, 400, p.error);
      set.photo = { mime: p.mime, data: p.buf };
    } else {
      const hasPhoto = existing && (await StaffIdCard.exists({ adminRef: req.admin._id, 'photo.data': { $ne: null } }));
      if (!hasPhoto) return fail(res, 400, 'Add a clear passport-size photo for the card.');
    }

    const card = await StaffIdCard.findOneAndUpdate(
      { adminRef: req.admin._id },
      { $set: set, $setOnInsert: { adminRef: req.admin._id } },
      { upsert: true, returnDocument: 'after', projection: { 'photo.data': 0 } }
    ).lean();

    await recordAuditLog({
      action: existing ? 'STAFF_IDCARD_REAPPLY' : 'STAFF_IDCARD_APPLY', admin: req.admin, targetType: 'StaffIdCard', targetId: String(card._id),
      details: { name, designation, branchCode: set.branchCode }, req
    });
    broadcastRealtimeEvent('idcards_updated');
    return res.status(existing ? 200 : 201).json({
      success: true,
      message: 'Request sent. The Master Admin will check and approve your ID card.',
      data: publicCard({ ...card, hasPhoto: true })
    });
  } catch (error) {
    console.error('[applyMyIdCard Error]:', error.message);
    return fail(res, 500, 'Could not send your ID card request.');
  }
};

// ---------------------------------------------------------------------------
// MASTER ADMIN: staff requests and cards
// ---------------------------------------------------------------------------
const ownerOnly = (req, res) => {
  if (isOwner(req)) return true;
  fail(res, 403, 'Only the Master Admin can manage staff ID cards.');
  return false;
};

export const listIdCards = async (req, res) => {
  try {
    if (!ownerOnly(req, res)) return undefined;
    const filter = {};
    const status = String(req.query.status || '');
    if (status && ['pending', 'approved', 'rejected', 'revoked'].includes(status)) filter.status = status;
    const q = String(req.query.q || '').trim();
    if (q) {
      const rx = searchRegex(q);
      filter.$or = [{ name: rx }, { cardNo: rx }, { phone: rx }, { designation: rx }, { email: rx }];
    }
    const [rows, counts, withPhoto] = await Promise.all([
      StaffIdCard.find(filter).select(NO_PHOTO).sort({ status: 1, requestedAt: -1 }).limit(300).lean(),
      StaffIdCard.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
      StaffIdCard.find({ ...filter, 'photo.data': { $ne: null } }).select('_id').lean()
    ]);
    const photoSet = new Set(withPhoto.map((x) => String(x._id)));
    // staff who never applied: so the owner can see who still needs a card
    const appliedIds = await StaffIdCard.distinct('adminRef');
    const notApplied = await Admin.find({ _id: { $nin: appliedIds }, isActive: { $ne: false } })
      .select('name email role branchCode').sort({ name: 1 }).limit(200).lean();
    return res.json({
      success: true,
      data: rows.map((c) => publicCard({ ...c, hasPhoto: photoSet.has(String(c._id)) })),
      counts: Object.fromEntries(counts.map((c) => [c._id, c.n])),
      notApplied: notApplied.map((a) => ({ id: a._id, name: a.name, email: a.email, branchCode: a.branchCode || '' }))
    });
  } catch (error) {
    console.error('[listIdCards Error]:', error.message);
    return fail(res, 500, 'Could not load ID cards.');
  }
};

const findCard = (id) => (isId(id) ? StaffIdCard.findById(id) : null);

export const getIdCard = async (req, res) => {
  try {
    if (!ownerOnly(req, res)) return undefined;
    const card = await StaffIdCard.findById(isId(req.params.id) ? req.params.id : null).select(NO_PHOTO).lean();
    if (!card) return fail(res, 404, 'ID card not found.');
    const hasPhoto = await StaffIdCard.exists({ _id: card._id, 'photo.data': { $ne: null } });
    return res.json({ success: true, data: { card: publicCard({ ...card, hasPhoto: Boolean(hasPhoto) }), branch: await loadBranch(card.branchCode), siteUrl: siteUrl() } });
  } catch (error) {
    console.error('[getIdCard Error]:', error.message);
    return fail(res, 500, 'Could not load the ID card.');
  }
};

export const getIdCardPhoto = async (req, res) => {
  try {
    if (!ownerOnly(req, res)) return undefined;
    return sendPhoto(res, isId(req.params.id) ? await StaffIdCard.findById(req.params.id).select('photo').lean() : null);
  } catch (error) {
    console.error('[getIdCardPhoto Error]:', error.message);
    return fail(res, 500, 'Could not load the photo.');
  }
};

export const approveIdCard = async (req, res) => {
  try {
    if (!ownerOnly(req, res)) return undefined;
    const card = await findCard(req.params.id);
    if (!card) return fail(res, 404, 'ID card not found.');
    if (card.status !== 'pending') return fail(res, 409, `This request is already ${card.status}.`);

    let validTill = addMonths(new Date(), 12);
    if (req.body?.validTill) {
      const key = String(req.body.validTill).slice(0, 10);
      const d = new Date(`${key}T00:00:00.000Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || Number.isNaN(d.getTime())) return fail(res, 400, 'Invalid "valid till" date.');
      if (key <= istToday()) return fail(res, 400, '"Valid till" must be a future date.');
      if (key > addMonths(new Date(), 60).toISOString().slice(0, 10)) return fail(res, 400, 'A card can be valid for at most 5 years.');
      validTill = d;
    }
    const designation = text(req.body?.designation, 60);
    if (designation) card.designation = designation;

    if (!card.cardNo) {
      const code = card.branchCode || getDefaultBranchCode();
      card.cardNo = `STF-${code}-${pad(await nextSeq(`staffcard:${code}`))}`;
    }
    card.status = 'approved';
    card.issuedOn = new Date();
    card.validTill = validTill;
    card.decidedAt = new Date();
    card.decidedBy = req.admin._id;
    card.decidedByName = req.admin.name || 'Master Admin';
    card.rejectReason = '';
    await card.save();

    await recordAuditLog({
      action: 'STAFF_IDCARD_APPROVE', admin: req.admin, targetType: 'StaffIdCard', targetId: card.cardNo,
      details: { name: card.name, validTill: validTill.toISOString().slice(0, 10) }, req
    });
    broadcastRealtimeEvent('idcards_updated');
    return res.json({ success: true, message: `ID card ${card.cardNo} approved for ${card.name}.`, data: publicCard({ ...card.toObject(), hasPhoto: true }) });
  } catch (error) {
    console.error('[approveIdCard Error]:', error.message);
    return fail(res, 500, 'Could not approve the ID card.');
  }
};

const decide = (to, from, action) => async (req, res) => {
  try {
    if (!ownerOnly(req, res)) return undefined;
    const reason = text(req.body?.reason, 300);
    if (reason.length < 3) return fail(res, 400, 'Write the reason (the staff member will see it).');
    const card = await findCard(req.params.id);
    if (!card) return fail(res, 404, 'ID card not found.');
    if (card.status !== from) return fail(res, 409, `This card is ${card.status}, not ${from}.`);
    card.status = to;
    card.rejectReason = reason;
    card.decidedAt = new Date();
    card.decidedBy = req.admin._id;
    card.decidedByName = req.admin.name || 'Master Admin';
    await card.save();
    await recordAuditLog({
      action, admin: req.admin, targetType: 'StaffIdCard', targetId: card.cardNo || String(card._id),
      details: { name: card.name, reason }, req
    });
    broadcastRealtimeEvent('idcards_updated');
    return res.json({ success: true, message: to === 'rejected' ? `Request from ${card.name} rejected.` : `ID card ${card.cardNo} revoked.` });
  } catch (error) {
    console.error(`[${action} Error]:`, error.message);
    return fail(res, 500, 'Could not update the ID card.');
  }
};
export const rejectIdCard = decide('rejected', 'pending', 'STAFF_IDCARD_REJECT');
export const revokeIdCard = decide('revoked', 'approved', 'STAFF_IDCARD_REVOKE');

/** Work-queue group for the Master Admin (notificationsController) */
export const idCardRequestsGroup = async () => {
  const [count, rows] = await Promise.all([
    StaffIdCard.countDocuments({ status: 'pending' }),
    StaffIdCard.find({ status: 'pending' }).select('name designation requestedAt').sort({ requestedAt: -1 }).limit(5).lean()
  ]);
  return {
    key: 'idcards', tab: 'id-cards', tone: 'blue',
    title: 'Staff ID card requests', action: 'Approve or reject',
    count,
    items: rows.map((c) => ({ id: String(c._id), title: c.name, sub: c.designation || 'Staff', at: c.requestedAt }))
  };
};

// ---------------------------------------------------------------------------
// STUDENT CARDS (from the approved admission)
// ---------------------------------------------------------------------------
const studentCardsAllowed = (req) => isOwner(req) || can(req.access, 'students', 'view');

export const listStudentCards = async (req, res) => {
  try {
    if (!studentCardsAllowed(req)) return fail(res, 403, 'You cannot view student ID cards.');
    const q = String(req.query.q || '').trim();
    const admFilter = { ...scope(req), status: { $in: ['approved', 'completed'] } };
    if (q) {
      const rx = searchRegex(q);
      admFilter.$or = [{ studentName: rx }, { studentId: rx }, { phone: rx }, { courseName: rx }, { admissionNo: rx }];
    }
    const adms = await Admission.find(admFilter).sort({ approvedAt: -1 }).limit(400)
      .select('studentRef studentId studentName phone courseName branchCode approvedAt').lean();
    const seen = new Map();
    for (const a of adms) if (!seen.has(String(a.studentRef))) seen.set(String(a.studentRef), a);
    const list = [...seen.values()].slice(0, 100);
    const refs = list.map((a) => a.studentRef);
    const [students, photos] = await Promise.all([
      Student.find({ _id: { $in: refs } }).select('name legalName studentId isActive status').lean(),
      StudentPhoto.find({ studentRef: { $in: refs } }).select('studentRef locked').lean()
    ]);
    const sMap = new Map(students.map((s) => [String(s._id), s]));
    const pMap = new Map(photos.map((p) => [String(p.studentRef), p]));
    const out = [];
    for (const a of list) {
      if (!(await canSeeStudent(req, a.studentRef))) continue;
      const s = sMap.get(String(a.studentRef));
      if (!s) continue;
      const p = pMap.get(String(a.studentRef));
      out.push({
        id: s._id, studentId: s.studentId || a.studentId || '', name: s.legalName || s.name, phone: a.phone || '',
        courseName: a.courseName, branchCode: a.branchCode || '', active: s.isActive !== false && s.status !== 'dropped',
        hasPhoto: Boolean(p), photoLocked: Boolean(p?.locked)
      });
    }
    return res.json({ success: true, data: out });
  } catch (error) {
    console.error('[listStudentCards Error]:', error.message);
    return fail(res, 500, 'Could not load student ID cards.');
  }
};

export const getStudentIdCard = async (req, res) => {
  try {
    if (!studentCardsAllowed(req)) return fail(res, 403, 'You cannot view student ID cards.');
    if (!isId(req.params.id)) return fail(res, 404, 'Student not found.');
    const st = await Student.findById(req.params.id).lean();
    if (!st || !canSeeBranch(req, st.branchCode) || !(await canSeeStudent(req, st._id))) return fail(res, 404, 'Student not found.');
    const first = await Admission.findOne({ studentRef: st._id, status: { $in: ['approved', 'completed'] } }).sort({ approvedAt: 1 }).lean();
    if (!first) return fail(res, 400, 'This student has no approved admission yet, so there is no ID card.');
    const batch = first.batchId ? await Batch.findById(first.batchId).select('code endDate').lean() : null;
    const validTill = st.accessValidTill || batch?.endDate || addMonths(first.approvedAt || Date.now(), first.durationMonths || 12);
    const hasPhoto = await StudentPhoto.exists({ studentRef: st._id });
    return res.json({
      success: true,
      data: {
        card: {
          studentId: st.studentId || '',
          name: st.legalName || st.name,
          courseName: first.courseName,
          batchCode: batch?.code || '',
          admissionNo: first.admissionNo,
          issuedOn: first.approvedAt,
          validTill,
          verifyKey: st.studentId ? idCardKey(st.studentId) : ''
        },
        hasPhoto: Boolean(hasPhoto),
        branch: await loadBranch(first.branchCode || st.branchCode),
        siteUrl: siteUrl()
      }
    });
  } catch (error) {
    console.error('[getStudentIdCard Error]:', error.message);
    return fail(res, 500, 'Could not load the student ID card.');
  }
};
