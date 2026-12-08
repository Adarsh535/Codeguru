/**
 * ============================================================================
 * CONTROLLER: STUDENT SELF PUNCH-IN (studentPunchController.js)
 * ============================================================================
 * A student marks their own attendance from the phone:
 *   - only for a running batch that has class today, in the class time window
 *     (30 min before start → end time); after start + 15 min it counts as late
 *   - GPS must be inside the branch radius (branch location set by the admin)
 *   - a selfie is required at punch-in (stored privately, see AttendanceSelfie)
 *   - the phone keeps a random device id; a phone used by two students on the
 *     same day, or a new phone, is flagged for the auditor
 * Every self punch waits in the staff audit queue (auditStatus 'pending')
 * until a teacher approves it. Staff marks for the day always win.
 */

import mongoose from 'mongoose';
import { Attendance, Batch } from '../../models/Academic.js';
import { Branch } from '../../models/Branch.js';
import { AttendanceSelfie } from '../../models/AttendanceSelfie.js';
import { broadcastRealtimeEvent } from '../../services/realtimeService.js';
import { isId, fail, istToday, canSeeBranch } from '../../services/opsHelpers.js';
import { isTeacherScoped, teacherBatchIds } from '../../services/teacherScope.js';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const EARLY_MIN = 30;        // punch-in opens this many minutes before class
const LATE_AFTER_MIN = 15;   // after start + 15 min → late
const MAX_ACCURACY_M = 150;  // GPS worse than this → ask to retry
const WEAK_GPS_M = 60;       // flagged for the auditor
const SELFIE_MIN = 2 * 1024;
const SELFIE_MAX = 70 * 1024;

const nowIstMinutes = () => {
  const d = new Date(Date.now() + 5.5 * 3600 * 1000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};
const toMinutes = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const weekdayOf = (key) => WEEKDAYS[new Date(`${key}T12:00:00Z`).getUTCDay()];
const dayKey = (d) => (d ? new Date(new Date(d).getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10) : '');

/** Distance in metres between two GPS points (haversine) */
export const distanceMetres = (lat1, lng1, lat2, lng2) => {
  const R = 6371000;
  const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
};

const branchPunch = (b) => ({
  code: b?.code || '',
  title: b?.title || '',
  enabled: Boolean(b?.studentPunch && Number.isFinite(b?.lat) && Number.isFinite(b?.lng)),
  lat: Number.isFinite(b?.lat) ? b.lat : null,
  lng: Number.isFinite(b?.lng) ? b.lng : null,
  radiusM: b?.punchRadiusM || 150
});

/** Is the batch on today, and where is "now" relative to its class window? */
const classWindow = (batch, today) => {
  const start = toMinutes(batch.startTime);
  const end = toMinutes(batch.endTime);
  const startOk = !batch.startDate || dayKey(batch.startDate) <= today;
  const endOk = !batch.endDate || dayKey(batch.endDate) >= today;
  const classToday = batch.status === 'running' && (batch.days || []).includes(weekdayOf(today)) && startOk && endOk;
  const now = nowIstMinutes();
  let state = 'closed';
  if (classToday && start !== null && end !== null) {
    if (now < start - EARLY_MIN) state = 'early';
    else if (now <= end) state = 'open';
    else state = 'over';
  }
  return { classToday, state, opensAt: start === null ? '' : `${String(Math.floor((start - EARLY_MIN + 1440) % 1440 / 60)).padStart(2, '0')}:${String((start - EARLY_MIN + 1440) % 60).padStart(2, '0')}`, lateAfter: start === null ? null : start + LATE_AFTER_MIN, now };
};

const recordView = (r) => (r ? {
  id: r._id,
  status: r.status,
  source: r.source,
  auditStatus: r.auditStatus,
  auditNote: r.auditNote || '',
  punchInAt: r.punchIn?.at || null,
  punchOutAt: r.punchOut?.at || null,
  distanceM: r.punchIn?.distanceM ?? null
} : null);

/** Read and check the GPS part of a punch body */
const readGps = (body) => {
  const lat = Number(body?.lat);
  const lng = Number(body?.lng);
  const accuracy = Number(body?.accuracy);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) {
    return { error: 'Location not received. Please allow location access and try again.' };
  }
  if (!Number.isFinite(accuracy) || accuracy <= 0) return { error: 'Location accuracy missing. Please try again.' };
  if (accuracy > MAX_ACCURACY_M) {
    return { error: `GPS signal is weak (±${Math.round(accuracy)} m). Turn on precise location, step near a window and try again.` };
  }
  return { lat, lng, accuracy: Math.round(accuracy) };
};

const readDevice = (req) => {
  const id = String(req.body?.deviceId || '');
  return {
    deviceId: /^[A-Za-z0-9-]{8,64}$/.test(id) ? id : '',
    device: String(req.headers['user-agent'] || '').replace(/[^\x20-\x7E]/g, '').slice(0, 140)
  };
};

/** data:image/jpeg;base64,... → Buffer (checked) */
const readSelfie = (dataUrl) => {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return { error: 'Please take a selfie to punch in.' };
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length < SELFIE_MIN) return { error: 'The selfie is not clear. Please take it again.' };
  if (buf.length > SELFIE_MAX) return { error: 'The selfie is too large. Please take it again.' };
  const jpeg = buf[0] === 0xff && buf[1] === 0xd8;
  const png = buf[0] === 0x89 && buf[1] === 0x50;
  const webp = buf.slice(8, 12).toString('ascii') === 'WEBP';
  if (!jpeg && !png && !webp) return { error: 'The selfie is not a valid photo.' };
  return { buf, mime: m[1] };
};

/** Load one of the student's batches that may be punched for today */
const loadMyBatch = async (req, batchId) => {
  if (!isId(batchId)) return { error: [400, 'Choose your batch.'] };
  const batch = await Batch.findOne({ _id: batchId, students: req.student._id }).lean();
  if (!batch) return { error: [404, 'Batch not found.'] };
  return { batch };
};

// ---------------------------------------------------------------------------
// GET /api/attendance/me/punch → today's batches with punch state
// ---------------------------------------------------------------------------
export const getPunchToday = async (req, res) => {
  try {
    const me = req.student._id;
    const today = istToday();
    const batches = await Batch.find({ students: me, status: 'running' })
      .select('code name courseName branchCode days startTime endTime startDate endDate status').lean();
    const codes = [...new Set(batches.map((b) => b.branchCode))];
    const [branches, records] = await Promise.all([
      Branch.find({ code: { $in: codes } }).lean(),
      Attendance.find({ studentRef: me, date: today, batchId: { $in: batches.map((b) => b._id) } }).lean()
    ]);
    const branchOf = new Map(branches.map((b) => [b.code, b]));
    const recOf = new Map(records.map((r) => [String(r.batchId), r]));
    return res.json({
      success: true,
      data: {
        today,
        rules: { earlyMinutes: EARLY_MIN, lateAfterMinutes: LATE_AFTER_MIN, maxAccuracyM: MAX_ACCURACY_M },
        batches: batches.map((b) => {
          const w = classWindow(b, today);
          return {
            batchId: b._id,
            code: b.code,
            name: b.name,
            courseName: b.courseName,
            startTime: b.startTime,
            endTime: b.endTime,
            days: b.days,
            classToday: w.classToday,
            window: w.state,
            opensAt: w.opensAt,
            branch: branchPunch(branchOf.get(b.branchCode)),
            record: recordView(recOf.get(String(b._id)))
          };
        })
      }
    });
  } catch (error) {
    console.error('[getPunchToday Error]:', error.message);
    return fail(res, 500, 'Could not load today\'s classes.');
  }
};

// ---------------------------------------------------------------------------
// POST /api/attendance/me/punch-in { batchId, lat, lng, accuracy, selfie, deviceId }
// ---------------------------------------------------------------------------
export const punchIn = async (req, res) => {
  try {
    const me = req.student._id;
    const today = istToday();
    const { batch, error: bErr } = await loadMyBatch(req, req.body?.batchId);
    if (bErr) return fail(res, ...bErr);

    const w = classWindow(batch, today);
    if (!w.classToday) return fail(res, 400, 'There is no class for this batch today.');
    if (w.state === 'early') return fail(res, 400, `Punch-in opens at ${w.opensAt} (30 minutes before class).`);
    if (w.state === 'over') return fail(res, 400, 'Class time is over. Ask your teacher to mark today\'s attendance.');

    const branch = branchPunch(await Branch.findOne({ code: batch.branchCode }).lean());
    if (!branch.enabled) return fail(res, 400, 'Self punch-in is not turned on for your branch yet. Your teacher will mark attendance.');

    const gps = readGps(req.body);
    if (gps.error) return fail(res, 400, gps.error);
    const distanceM = distanceMetres(gps.lat, gps.lng, branch.lat, branch.lng);
    // a little benefit of the doubt for GPS error, at most 50 m
    if (distanceM - Math.min(gps.accuracy, 50) > branch.radiusM) {
      return fail(res, 400, `You are about ${distanceM} m away from ${branch.title || 'the branch'}. Punch in from inside the institute (within ${branch.radiusM} m).`, { distanceM, radiusM: branch.radiusM });
    }

    const selfie = readSelfie(req.body?.selfie);
    if (selfie.error) return fail(res, 400, selfie.error);

    const existing = await Attendance.findOne({ studentRef: me, batchId: batch._id, date: today }).lean();
    if (existing?.source === 'staff') return fail(res, 409, 'Your teacher has already marked today\'s attendance.');
    if (existing?.punchIn?.at) return fail(res, 409, 'You have already punched in today.');

    const { deviceId, device } = readDevice(req);
    const flags = [];
    if (gps.accuracy > WEAK_GPS_M) flags.push('weak_gps');
    if (!deviceId) flags.push('no_device_id');
    else {
      const [shared, last] = await Promise.all([
        Attendance.exists({ date: today, studentRef: { $ne: me }, 'punchIn.deviceId': deviceId }),
        Attendance.findOne({ studentRef: me, source: 'student', 'punchIn.deviceId': { $ne: '' } }).sort({ date: -1 }).select('punchIn.deviceId').lean()
      ]);
      if (shared) flags.push('shared_device');
      if (last && last.punchIn?.deviceId && last.punchIn.deviceId !== deviceId) flags.push('new_device');
    }

    const late = w.lateAfter !== null && w.now > w.lateAfter;
    const stored = await AttendanceSelfie.create({ studentRef: me, branchCode: batch.branchCode, mime: selfie.mime, data: selfie.buf });
    let rec;
    try {
      rec = await Attendance.create({
        studentRef: me,
        studentId: req.student.studentId || '',
        studentName: req.student.name || '',
        batchId: batch._id,
        branchCode: batch.branchCode,
        date: today,
        status: late ? 'late' : 'present',
        source: 'student',
        auditStatus: 'pending',
        punchIn: { at: new Date(), lat: gps.lat, lng: gps.lng, distanceM, accuracyM: gps.accuracy, selfieUrl: `db:${stored._id}`, deviceId, device },
        flags
      });
    } catch (e) {
      await AttendanceSelfie.deleteOne({ _id: stored._id });
      if (e?.code === 11000) return fail(res, 409, 'Today\'s attendance is already recorded.');
      throw e;
    }
    await AttendanceSelfie.updateOne({ _id: stored._id }, { attendanceId: rec._id });

    broadcastRealtimeEvent('attendance');
    return res.status(201).json({
      success: true,
      message: late ? 'Punched in (late). Your teacher will check it.' : 'Punched in. Your teacher will check it.',
      data: recordView(rec)
    });
  } catch (error) {
    console.error('[punchIn Error]:', error.message);
    return fail(res, 500, 'Could not punch in. Please try again.');
  }
};

// ---------------------------------------------------------------------------
// POST /api/attendance/me/punch-out { batchId, lat, lng, accuracy, deviceId }
// ---------------------------------------------------------------------------
export const punchOut = async (req, res) => {
  try {
    const today = istToday();
    const { batch, error: bErr } = await loadMyBatch(req, req.body?.batchId);
    if (bErr) return fail(res, ...bErr);
    const rec = await Attendance.findOne({ studentRef: req.student._id, batchId: batch._id, date: today });
    if (!rec || rec.source !== 'student' || !rec.punchIn?.at) return fail(res, 400, 'Punch in first.');
    if (rec.punchOut?.at) return fail(res, 409, 'You have already punched out today.');

    const gps = readGps(req.body);
    if (gps.error) return fail(res, 400, gps.error);
    const branch = branchPunch(await Branch.findOne({ code: batch.branchCode }).lean());
    const distanceM = branch.lat === null ? null : distanceMetres(gps.lat, gps.lng, branch.lat, branch.lng);
    const { deviceId, device } = readDevice(req);
    rec.punchOut = { at: new Date(), lat: gps.lat, lng: gps.lng, distanceM, accuracyM: gps.accuracy, selfieUrl: '', deviceId, device };
    if (distanceM !== null && distanceM - Math.min(gps.accuracy, 50) > branch.radiusM && !rec.flags.includes('out_away')) rec.flags.push('out_away');
    await rec.save();
    broadcastRealtimeEvent('attendance');
    return res.json({ success: true, message: 'Punched out. See you next class!', data: recordView(rec) });
  } catch (error) {
    console.error('[punchOut Error]:', error.message);
    return fail(res, 500, 'Could not punch out. Please try again.');
  }
};

// ---------------------------------------------------------------------------
// GET /api/attendance/:id/selfie   (staff, audit) → the stored photo
// ---------------------------------------------------------------------------
export const getPunchSelfie = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Not found.');
    const rec = await Attendance.findById(req.params.id).select('branchCode batchId punchIn').lean();
    if (!rec || !canSeeBranch(req, rec.branchCode)) return fail(res, 404, 'Not found.');
    if (isTeacherScoped(req) && !(await teacherBatchIds(req)).map(String).includes(String(rec.batchId))) return fail(res, 404, 'Not found.');
    const ref = String(rec.punchIn?.selfieUrl || '');
    if (!ref.startsWith('db:') || !isId(ref.slice(3))) return fail(res, 404, 'No selfie (older than 60 days are removed).');
    const photo = await AttendanceSelfie.findById(new mongoose.Types.ObjectId(ref.slice(3))).lean();
    if (!photo) return fail(res, 404, 'Selfie removed (kept for 60 days).');
    res.set('Content-Type', photo.mime || 'image/jpeg');
    res.set('Cache-Control', 'private, max-age=3600');
    res.set('X-Content-Type-Options', 'nosniff');
    return res.send(Buffer.from(photo.data.buffer || photo.data));
  } catch (error) {
    console.error('[getPunchSelfie Error]:', error.message);
    return fail(res, 500, 'Could not load the selfie.');
  }
};
