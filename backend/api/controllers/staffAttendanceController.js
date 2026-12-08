/**
 * ============================================================================
 * CONTROLLER: STAFF ATTENDANCE (staffAttendanceController.js)
 * ============================================================================
 *   GET  /api/staff-attendance/me?month=YYYY-MM   my today + month, office timings
 *   POST /api/staff-attendance/check-in           opens at 10:00 IST (late after the grace time)
 *   POST /api/staff-attendance/check-out { reason }   from 18:50 IST; earlier needs a reason (early leave)
 *   GET  /api/staff-attendance/day?date=          everyone for one day (Master Admin / managers)
 *   GET  /api/staff-attendance/month?month=       monthly sheet (Master Admin / managers)
 *   PUT  /api/staff-attendance/:adminId/:day      mark leave / absent / correct times (managers)
 *   GET  /api/staff-attendance/config             office timings
 *   PUT  /api/staff-attendance/config             change timings (owner only)
 *
 * Who sees everyone: owner, and roles with Staff & Access "view" (own branch).
 * Who may correct: owner, and roles with Staff & Access "edit" (own branch).
 * The Master Admin account itself does not mark attendance.
 */

import mongoose from 'mongoose';
import { StaffAttendance, StaffAttendanceConfig, STAFF_ATT_STATUSES } from '../../models/StaffAttendance.js';
import { Admin } from '../../models/Admin.js';
import { Role } from '../../models/Role.js';
import { can, branchFilter, inBranch } from '../../services/accessService.js';
import { recordAuditLog } from '../../services/auditService.js';
import { broadcastRealtimeEvent } from '../../services/realtimeService.js';
import { cleanText } from '../../utils/sanitizeInput.js';
import { fail, istToday, isDateKey } from '../../services/opsHelpers.js';

const IST_MS = 5.5 * 3600 * 1000;
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const seesAllStaffAttendance = (a) => Boolean(a?.isOwner || can(a, 'staff', 'view'));
const canCorrect = (a) => Boolean(a?.isOwner || can(a, 'staff', 'edit'));

const toMin = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };
const fmt12 = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
/** Minutes since midnight in India for a Date */
const istMinutes = (d = new Date()) => { const x = new Date(d.getTime() + IST_MS); return x.getUTCHours() * 60 + x.getUTCMinutes(); };
/** Date for HH:MM on an IST day */
const istAt = (day, hhmm) => new Date(`${day}T${hhmm}:00+05:30`);
const weekday = (day) => new Date(`${day}T12:00:00+05:30`).getUTCDay();
export const monthDays = (month) => {
  const [y, m] = month.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
};
const clientIp = (req) => String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim().slice(0, 64);

export const getConfig = async () => {
  let cfg = await StaffAttendanceConfig.findOne({ key: 'default' }).lean();
  if (!cfg) cfg = (await StaffAttendanceConfig.create({ key: 'default', startedOn: istToday() })).toObject();
  if (!cfg.startedOn) {
    cfg = await StaffAttendanceConfig.findOneAndUpdate({ key: 'default' }, { $set: { startedOn: istToday() } }, { returnDocument: 'after' }).lean();
  }
  return cfg;
};
const publicConfig = (c) => ({
  checkInFrom: c.checkInFrom,
  graceMinutes: c.graceMinutes,
  lateAfter: (() => { const t = toMin(c.checkInFrom) + c.graceMinutes; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; })(),
  checkOutAt: c.checkOutAt,
  halfDayMinutes: c.halfDayMinutes,
  weeklyOff: c.weeklyOff || [0],
  holidays: c.holidays || [],
  label: `${fmt12(c.checkInFrom)} – ${fmt12(c.checkOutAt)}`,
  startedOn: c.startedOn || '',
  updatedByName: c.updatedByName || ''
});

/** Working day? Returns '' or the reason it is off ('Sunday', holiday title) */
export const offReason = (cfg, day) => {
  const h = (cfg.holidays || []).find((x) => x.day === day);
  if (h) return h.title || 'Holiday';
  if ((cfg.weeklyOff || []).includes(weekday(day))) return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][weekday(day)];
  return '';
};

/** Status from times */
const computeStatus = (cfg, rec) => {
  if (['leave', 'absent', 'holiday'].includes(rec.status) && rec.source === 'admin') return rec.status;
  if (!rec.checkInAt) return rec.status || 'absent';
  const lateMin = Math.max(0, istMinutes(rec.checkInAt) - (toMin(cfg.checkInFrom) + cfg.graceMinutes));
  rec.lateMinutes = lateMin;
  if (rec.checkOutAt) {
    rec.workedMinutes = Math.max(0, Math.round((rec.checkOutAt - rec.checkInAt) / 60000));
    if (rec.workedMinutes < cfg.halfDayMinutes) return 'half_day';
  }
  return lateMin > 0 ? 'late' : 'present';
};

/** Staff who forgot to check out on an earlier day: close at shift end */
export const closeOpenDays = async (cfg, filter = {}) => {
  const today = istToday();
  const open = await StaffAttendance.find({ ...filter, day: { $lt: today }, checkInAt: { $ne: null }, checkOutAt: null });
  for (const rec of open) {
    const end = istAt(rec.day, cfg.checkOutAt);
    rec.checkOutAt = end > rec.checkInAt ? end : rec.checkInAt;
    rec.autoCheckout = true;
    rec.status = computeStatus(cfg, rec);
    await rec.save();
  }
};

const staffMeta = async (admin, access) => ({
  name: admin.name || 'Staff',
  roleName: access?.roleName || '',
  branchCode: admin.branchCode || ''
});

const publicRec = (r) => r && ({
  id: r._id,
  adminId: r.adminId,
  name: r.name,
  roleName: r.roleName,
  branchCode: r.branchCode,
  day: r.day,
  checkInAt: r.checkInAt,
  checkOutAt: r.checkOutAt,
  status: r.status,
  lateMinutes: r.lateMinutes || 0,
  earlyLeave: Boolean(r.earlyLeave),
  earlyReason: r.earlyReason || '',
  autoCheckout: Boolean(r.autoCheckout),
  workedMinutes: r.workedMinutes || 0,
  note: r.note || '',
  source: r.source,
  editedByName: r.editedByName || '',
  checkInIp: r.checkInIp || ''
});

/** Staff in reach (no Master Admin accounts, active only) */
export const staffInReach = async (access) => {
  const admins = await Admin.find({ isActive: { $ne: false }, role: { $ne: 'Master Admin' }, ...branchFilter(access) })
    .select('name email roleId role branchCode createdAt').sort({ name: 1 }).lean();
  const roles = await Role.find({ _id: { $in: admins.map((a) => a.roleId).filter(Boolean) } }).select('name').lean();
  const roleName = new Map(roles.map((r) => [String(r._id), r.name]));
  return admins.map((a) => ({
    id: String(a._id), name: a.name, email: a.email, branchCode: a.branchCode || '',
    roleName: a.roleId ? roleName.get(String(a.roleId)) || '' : (a.role || ''),
    joinedDay: a.createdAt ? new Date(new Date(a.createdAt).getTime() + IST_MS).toISOString().slice(0, 10) : ''
  }));
};

// ---------------------------------------------------------------------------
// MY ATTENDANCE
// ---------------------------------------------------------------------------
export const getMyAttendance = async (req, res) => {
  try {
    const cfg = await getConfig();
    await closeOpenDays(cfg, { adminId: req.admin._id });
    const today = istToday();
    const month = /^\d{4}-\d{2}$/.test(String(req.query.month || '')) ? req.query.month : today.slice(0, 7);
    const rows = await StaffAttendance.find({ adminId: req.admin._id, day: { $regex: `^${month}` } }).sort({ day: 1 }).lean();
    const todayRec = rows.find((r) => r.day === today) || (month === today.slice(0, 7) ? null : await StaffAttendance.findOne({ adminId: req.admin._id, day: today }).lean());
    const nowMin = istMinutes();
    const isOwner = Boolean(req.access?.isOwner);
    const off = offReason(cfg, today);

    const days = monthDays(month).filter((d) => d <= today && (!cfg.startedOn || d >= cfg.startedOn || rows.some((x) => x.day === d))).map((d) => {
      const r = rows.find((x) => x.day === d);
      if (r) return { day: d, ...publicRec(r) };
      if (cfg.startedOn && d < cfg.startedOn) return { day: d, status: '' };
      const o = offReason(cfg, d);
      return { day: d, status: o ? 'off' : (d === today ? 'pending' : 'absent'), offReason: o };
    });

    return res.json({
      success: true,
      today,
      nowMinutes: nowMin,
      config: publicConfig(cfg),
      isOwner,
      seesAll: seesAllStaffAttendance(req.access),
      todayOff: off,
      today_record: publicRec(todayRec),
      canCheckIn: !isOwner && !off && !todayRec?.checkInAt && !['leave', 'holiday'].includes(todayRec?.status) && nowMin >= toMin(cfg.checkInFrom) && nowMin < toMin(cfg.checkOutAt),
      canCheckOut: !isOwner && Boolean(todayRec?.checkInAt) && !todayRec?.checkOutAt,
      checkOutNeedsReason: nowMin < toMin(cfg.checkOutAt),
      month,
      days,
      summary: summarise(days)
    });
  } catch (error) {
    console.error('[getMyAttendance Error]:', error.message);
    return fail(res, 500, 'Could not load your attendance');
  }
};

const summarise = (days) => {
  const s = { present: 0, late: 0, half_day: 0, leave: 0, absent: 0, off: 0, workedMinutes: 0 };
  days.forEach((d) => {
    if (d.status === 'holiday') s.off += 1;
    else if (s[d.status] !== undefined) s[d.status] += 1;
    s.workedMinutes += d.workedMinutes || 0;
  });
  s.daysPresent = s.present + s.late + s.half_day;
  return s;
};

export const checkIn = async (req, res) => {
  try {
    if (req.access?.isOwner) return fail(res, 400, 'The Master Admin account does not mark attendance.');
    const cfg = await getConfig();
    const today = istToday();
    const now = new Date();
    if (istMinutes(now) < toMin(cfg.checkInFrom)) {
      return fail(res, 400, `Attendance opens at ${fmt12(cfg.checkInFrom)}. Please check in after that.`);
    }
    if (istMinutes(now) >= toMin(cfg.checkOutAt)) {
      return fail(res, 400, `Office time is over (${fmt12(cfg.checkOutAt)}). Ask the admin to correct today's attendance.`);
    }
    const existing = await StaffAttendance.findOne({ adminId: req.admin._id, day: today });
    if (existing?.checkInAt) return fail(res, 409, `You already checked in today at ${new Date(existing.checkInAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}.`);
    if (existing && ['leave', 'holiday'].includes(existing.status)) return fail(res, 400, `Today is marked as ${existing.status} for you.`);

    const rec = existing || new StaffAttendance({ adminId: req.admin._id, day: today });
    Object.assign(rec, await staffMeta(req.admin, req.access), { checkInAt: now, checkInIp: clientIp(req), source: 'self' });
    rec.status = computeStatus(cfg, rec);
    await rec.save();
    broadcastRealtimeEvent('staff_attendance_updated', { type: 'staff_attendance_updated' });
    const late = rec.status === 'late';
    return res.status(201).json({
      success: true,
      message: late ? `Checked in. You are ${rec.lateMinutes} min late today.` : 'Checked in successfully. Have a good day!',
      data: publicRec(rec)
    });
  } catch (error) {
    if (error.code === 11000) return fail(res, 409, 'You already checked in today.');
    console.error('[checkIn Error]:', error.message);
    return fail(res, 500, 'Could not check in. Please try again.');
  }
};

export const checkOut = async (req, res) => {
  try {
    const cfg = await getConfig();
    const today = istToday();
    const rec = await StaffAttendance.findOne({ adminId: req.admin._id, day: today });
    if (!rec?.checkInAt) return fail(res, 400, 'You have not checked in today.');
    if (rec.checkOutAt) return fail(res, 409, 'You already checked out today.');
    const now = new Date();
    const early = istMinutes(now) < toMin(cfg.checkOutAt);
    const reason = cleanText(String(req.body?.reason || '')).trim().slice(0, 300);
    if (early && reason.length < 3) {
      return fail(res, 400, `Check-out time is ${fmt12(cfg.checkOutAt)}. To leave early, write the reason.`, { needsReason: true });
    }
    rec.checkOutAt = now;
    rec.checkOutIp = clientIp(req);
    rec.earlyLeave = early;
    rec.earlyReason = early ? reason : '';
    rec.status = computeStatus(cfg, rec);
    await rec.save();
    broadcastRealtimeEvent('staff_attendance_updated', { type: 'staff_attendance_updated' });
    const h = Math.floor(rec.workedMinutes / 60);
    const m = rec.workedMinutes % 60;
    return res.json({ success: true, message: `Checked out. You worked ${h}h ${m}m today.`, data: publicRec(rec) });
  } catch (error) {
    console.error('[checkOut Error]:', error.message);
    return fail(res, 500, 'Could not check out. Please try again.');
  }
};

// ---------------------------------------------------------------------------
// ADMIN: DAY BOARD + MONTH SHEET
// ---------------------------------------------------------------------------
export const getDayBoard = async (req, res) => {
  try {
    if (!seesAllStaffAttendance(req.access)) return fail(res, 403, 'Only the Master Admin can see everyone\'s attendance');
    const cfg = await getConfig();
    await closeOpenDays(cfg, branchFilter(req.access));
    const today = istToday();
    const day = isDateKey(req.query.date) ? req.query.date : today;
    if (day > today) return fail(res, 400, 'Choose today or an earlier day');
    const [staff, recs] = await Promise.all([
      staffInReach(req.access),
      StaffAttendance.find({ day, ...branchFilter(req.access) }).lean()
    ]);
    const byId = new Map(recs.map((r) => [String(r.adminId), r]));
    const off = offReason(cfg, day);
    const nowMin = istMinutes();
    const pastCutoff = day < today || nowMin >= toMin(cfg.checkInFrom) + cfg.graceMinutes;
    const rows = staff
      .filter((s) => !s.joinedDay || s.joinedDay <= day || byId.has(s.id))
      .map((s) => {
        const r = byId.get(s.id);
        if (r) return { ...s, ...publicRec(r), adminId: s.id, name: s.name, roleName: s.roleName || r.roleName };
        let status = off ? 'off' : (pastCutoff ? 'absent' : 'pending');
        if (cfg.startedOn && day < cfg.startedOn) status = '';
        return { ...s, adminId: s.id, day, status, offReason: off };
      });
    const counts = rows.reduce((c, r) => { c[r.status] = (c[r.status] || 0) + 1; return c; }, {});
    counts.in = rows.filter((r) => r.checkInAt && !r.checkOutAt).length;
    counts.total = rows.length;
    return res.json({ success: true, day, today, off, config: publicConfig(cfg), canCorrect: canCorrect(req.access), counts, data: rows });
  } catch (error) {
    console.error('[getDayBoard Error]:', error.message);
    return fail(res, 500, 'Could not load attendance');
  }
};

export const getMonthSheet = async (req, res) => {
  try {
    if (!seesAllStaffAttendance(req.access)) return fail(res, 403, 'Only the Master Admin can see everyone\'s attendance');
    const cfg = await getConfig();
    await closeOpenDays(cfg, branchFilter(req.access));
    const today = istToday();
    const month = /^\d{4}-\d{2}$/.test(String(req.query.month || '')) ? req.query.month : today.slice(0, 7);
    const allDays = monthDays(month);
    const [staff, recs] = await Promise.all([
      staffInReach(req.access),
      StaffAttendance.find({ day: { $regex: `^${month}` }, ...branchFilter(req.access) }).lean()
    ]);
    const key = (id, d) => `${id}|${d}`;
    const map = new Map(recs.map((r) => [key(String(r.adminId), r.day), r]));
    const nowMin = istMinutes();
    const rows = staff.map((s) => {
      const cells = allDays.map((d) => {
        const r = map.get(key(s.id, d));
        if (r) return { day: d, status: r.status, checkInAt: r.checkInAt, checkOutAt: r.checkOutAt, workedMinutes: r.workedMinutes || 0, lateMinutes: r.lateMinutes || 0, autoCheckout: r.autoCheckout, earlyLeave: r.earlyLeave, note: r.note || '' };
        if (d > today || (s.joinedDay && d < s.joinedDay) || (cfg.startedOn && d < cfg.startedOn)) return { day: d, status: '' };
        const o = offReason(cfg, d);
        if (o) return { day: d, status: 'off', offReason: o };
        if (d === today && nowMin < toMin(cfg.checkInFrom) + cfg.graceMinutes) return { day: d, status: 'pending' };
        return { day: d, status: 'absent' };
      });
      return { ...s, cells, summary: summarise(cells) };
    });
    return res.json({
      success: true, month, today, config: publicConfig(cfg), canCorrect: canCorrect(req.access),
      days: allDays.map((d) => ({ day: d, weekday: weekday(d), off: offReason(cfg, d) })),
      data: rows
    });
  } catch (error) {
    console.error('[getMonthSheet Error]:', error.message);
    return fail(res, 500, 'Could not load the month sheet');
  }
};

/** PUT /:adminId/:day  { status, checkIn: 'HH:MM', checkOut: 'HH:MM', note } */
export const correctAttendance = async (req, res) => {
  try {
    if (!canCorrect(req.access)) return fail(res, 403, 'Only the Master Admin can correct attendance');
    const { adminId, day } = req.params;
    if (!mongoose.isValidObjectId(adminId) || !isDateKey(day)) return fail(res, 400, 'Invalid staff or date');
    if (day > istToday()) return fail(res, 400, 'Cannot mark a future day');
    const staff = await Admin.findById(adminId).select('name branchCode role roleId').lean();
    if (!staff || staff.role === 'Master Admin') return fail(res, 404, 'Staff not found');
    if (!inBranch(req.access, staff.branchCode)) return fail(res, 403, 'This staff member is not in your branch');

    const cfg = await getConfig();
    const body = req.body || {};
    const status = String(body.status || '');
    if (status && !['present', 'leave', 'absent', 'holiday', 'clear'].includes(status)) return fail(res, 400, 'Unknown status');
    for (const k of ['checkIn', 'checkOut']) {
      if (body[k] && !HHMM.test(String(body[k]))) return fail(res, 400, 'Time must be HH:MM (24-hour)');
    }

    if (status === 'clear') {
      await StaffAttendance.deleteOne({ adminId, day });
      await recordAuditLog({ action: 'STAFF_ATTENDANCE', admin: req.admin, targetType: 'Admin', targetId: adminId, details: { attendance: day, cleared: true }, req });
      broadcastRealtimeEvent('staff_attendance_updated', { type: 'staff_attendance_updated' });
      return res.json({ success: true, message: 'Attendance cleared', data: null });
    }

    let rec = await StaffAttendance.findOne({ adminId, day });
    const before = rec ? publicRec(rec.toObject()) : null;
    if (!rec) {
      const role = staff.roleId ? await Role.findById(staff.roleId).select('name').lean() : null;
      rec = new StaffAttendance({ adminId, day, name: staff.name, roleName: role?.name || '', branchCode: staff.branchCode || '' });
    }
    rec.source = 'admin';
    rec.editedByName = req.admin?.name || 'Admin';
    rec.editedAt = new Date();
    if (body.note !== undefined) rec.note = cleanText(String(body.note)).trim().slice(0, 300);

    if (['leave', 'absent', 'holiday'].includes(status)) {
      rec.status = status;
      rec.checkInAt = null;
      rec.checkOutAt = null;
      rec.workedMinutes = 0;
      rec.lateMinutes = 0;
      rec.earlyLeave = false;
      rec.autoCheckout = false;
    } else {
      if (body.checkIn) rec.checkInAt = istAt(day, body.checkIn);
      if (body.checkOut) rec.checkOutAt = istAt(day, body.checkOut);
      if (!rec.checkInAt) rec.checkInAt = istAt(day, cfg.checkInFrom);
      if (rec.checkOutAt && rec.checkOutAt <= rec.checkInAt) return fail(res, 400, 'Check-out must be after check-in');
      rec.autoCheckout = false;
      rec.earlyLeave = rec.checkOutAt ? istMinutes(rec.checkOutAt) < toMin(cfg.checkOutAt) : false;
      rec.status = 'present';
      rec.source = 'self'; // recompute from times
      rec.status = computeStatus(cfg, rec);
      rec.source = 'admin';
    }
    await rec.save();
    await recordAuditLog({
      action: 'STAFF_ATTENDANCE', admin: req.admin, targetType: 'Admin', targetId: adminId,
      details: { attendance: day, before: before && { status: before.status, checkInAt: before.checkInAt, checkOutAt: before.checkOutAt }, after: { status: rec.status, checkInAt: rec.checkInAt, checkOutAt: rec.checkOutAt, note: rec.note } }, req
    });
    broadcastRealtimeEvent('staff_attendance_updated', { type: 'staff_attendance_updated' });
    return res.json({ success: true, message: 'Attendance saved', data: publicRec(rec) });
  } catch (error) {
    console.error('[correctAttendance Error]:', error.message);
    return fail(res, 500, 'Could not save attendance');
  }
};

// ---------------------------------------------------------------------------
// CONFIG
// ---------------------------------------------------------------------------
export const getAttendanceConfig = async (req, res) => {
  try {
    return res.json({ success: true, data: publicConfig(await getConfig()), canEdit: Boolean(req.access?.isOwner) });
  } catch (error) {
    return fail(res, 500, 'Could not load office timings');
  }
};

export const updateAttendanceConfig = async (req, res) => {
  try {
    if (!req.access?.isOwner) return fail(res, 403, 'Only the Master Admin can change office timings');
    const b = req.body || {};
    const set = {};
    if (b.checkInFrom !== undefined) { if (!HHMM.test(b.checkInFrom)) return fail(res, 400, 'Check-in time must be HH:MM'); set.checkInFrom = b.checkInFrom; }
    if (b.checkOutAt !== undefined) { if (!HHMM.test(b.checkOutAt)) return fail(res, 400, 'Check-out time must be HH:MM'); set.checkOutAt = b.checkOutAt; }
    if (b.graceMinutes !== undefined) { const n = parseInt(b.graceMinutes, 10); if (!(n >= 0 && n <= 180)) return fail(res, 400, 'Grace must be 0–180 minutes'); set.graceMinutes = n; }
    if (b.halfDayMinutes !== undefined) { const n = parseInt(b.halfDayMinutes, 10); if (!(n >= 0 && n <= 720)) return fail(res, 400, 'Half day must be 0–720 minutes'); set.halfDayMinutes = n; }
    if (b.weeklyOff !== undefined) {
      if (!Array.isArray(b.weeklyOff) || b.weeklyOff.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) return fail(res, 400, 'Weekly off must be days 0–6');
      set.weeklyOff = [...new Set(b.weeklyOff)];
    }
    if (b.holidays !== undefined) {
      if (!Array.isArray(b.holidays)) return fail(res, 400, 'Holidays must be a list');
      set.holidays = b.holidays.filter((h) => isDateKey(h?.day)).slice(0, 100).map((h) => ({ day: h.day, title: cleanText(String(h.title || 'Holiday')).slice(0, 60) }));
    }
    const cfg = await getConfig();
    const checkIn = set.checkInFrom || cfg.checkInFrom;
    const checkOut = set.checkOutAt || cfg.checkOutAt;
    if (toMin(checkOut) <= toMin(checkIn)) return fail(res, 400, 'Check-out time must be after check-in time');
    set.updatedByName = req.admin?.name || 'Admin';
    const updated = await StaffAttendanceConfig.findOneAndUpdate({ key: 'default' }, { $set: set }, { returnDocument: 'after', upsert: true }).lean();
    await recordAuditLog({ action: 'STAFF_ATTENDANCE', admin: req.admin, targetType: 'Settings', targetId: 'staff-attendance', details: { officeTimings: set }, req });
    broadcastRealtimeEvent('staff_attendance_updated', { type: 'staff_attendance_updated' });
    return res.json({ success: true, message: 'Office timings saved', data: publicConfig(updated) });
  } catch (error) {
    console.error('[updateAttendanceConfig Error]:', error.message);
    return fail(res, 500, 'Could not save office timings');
  }
};

export { STAFF_ATT_STATUSES };
