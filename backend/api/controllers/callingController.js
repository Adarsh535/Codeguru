/**
 * ============================================================================
 * CONTROLLER: CALLING (callingController.js)  -  Phase 3
 * ============================================================================
 *   GET  /api/leads/calling/queue        call list (mine / unassigned / due / all)
 *   GET  /api/leads/calling/callers      staff a lead can be given to
 *   GET  /api/leads/calling/report       calls per caller for one day
 *   POST /api/leads/calling/auto-assign  give unassigned leads to callers (round-robin)
 *   PUT  /api/leads/:id/assign           give one lead to a caller (or take it back)
 *   POST /api/leads/:id/call             save a call result
 *   GET  /api/leads/:id/calls            call history
 *
 * Callers (Calling Team role) only see and update leads given to them.
 * Managers (anyone who may add or delete leads, and the owner) see the whole
 * branch and can assign.
 */

import mongoose from 'mongoose';
import { Lead, CALL_STATUSES } from '../../models/Lead.js';
import { Admin } from '../../models/Admin.js';
import { Role } from '../../models/Role.js';
import { can, branchFilter } from '../../services/accessService.js';
import { recordAuditLog } from '../../services/auditService.js';
import { broadcastRealtimeEvent } from '../../services/realtimeService.js';
import { cleanText } from '../../utils/sanitizeInput.js';
import { fail, istToday, isDateKey, searchRegex, pageParams } from '../../services/opsHelpers.js';
import { pickNextCaller, applyAssignment, leadBranch } from '../../services/leadAssignService.js';
import { getDefaultBranchCode } from '../../services/studentIdService.js';
import { notifyLeadUpdateOnTelegram } from '../../services/telegramService.js';

const LEAD_STATUSES = ['New', 'Contacted', 'In Progress', 'Enrolled'];
const STATUS_MAP = new Map(CALL_STATUSES.map((s) => [s.key, s]));
const OPEN_FOR_FOLLOW_UP = ['interested', 'call_later', 'not_picked', 'counselling_ready'];
const MAX_HISTORY = 50;

const isManager = (req) => {
  const a = req.access;
  return Boolean(a?.isOwner || can(a, 'leads', 'add') || can(a, 'leads', 'delete'));
};
const myId = (req) => req.admin?._id;

/** IST day as a Date range */
const istDayRange = (key) => {
  const start = new Date(`${key}T00:00:00+05:30`);
  return { start, end: new Date(start.getTime() + 24 * 3600 * 1000) };
};

/** Branch the request works in: own branch for branch staff, ?branch= for owner / all-branch roles */
const requestedBranchFilter = (req) => {
  const base = branchFilter(req.access);
  const a = req.access || {};
  const wanted = String(req.query.branch || req.body?.branch || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (wanted && (a.isOwner || a.branchScope === 'all')) {
    return { branchCode: wanted === getDefaultBranchCode() ? { $in: [wanted, '', null] } : wanted };
  }
  return base;
};

const publicLead = (l) => ({
  id: l._id,
  leadId: l.leadId || '',
  name: l.name,
  phone: l.phone || '',
  email: l.email || '',
  course: l.course || '',
  city: l.city || l.location || '',
  status: l.status,
  branchCode: (l.branchCode || '').toUpperCase() || getDefaultBranchCode(),
  studentId: l.studentId || '',
  notes: l.notes || '',
  assignedTo: l.assignedTo || null,
  assignedName: l.assignedName || '',
  callStatus: l.callStatus || '',
  followUpAt: l.followUpAt || null,
  lastCallAt: l.lastCallAt || null,
  callCount: l.callCount || 0,
  lastCall: Array.isArray(l.calls) && l.calls.length ? l.calls[l.calls.length - 1] : null,
  createdAt: l.createdAt
});

const findLead = (req) => {
  const { id } = req.params;
  const q = mongoose.isValidObjectId(id) ? { _id: id } : { leadId: id };
  return Lead.findOne({ ...q, ...branchFilter(req.access) });
};

// ---------------------------------------------------------------------------
// QUEUE
// ---------------------------------------------------------------------------
export const getCallQueue = async (req, res) => {
  try {
    const manager = isManager(req);
    const { page, limit, skip } = pageParams(req, 50);
    const endOfToday = istDayRange(istToday()).end;

    const base = { ...requestedBranchFilter(req), status: { $ne: 'Enrolled' } };
    if (!manager) base.assignedTo = myId(req);

    const views = {
      mine: { assignedTo: myId(req) },
      unassigned: { assignedTo: null },
      fresh: { callStatus: { $in: ['', null] } },
      due: { callStatus: { $in: OPEN_FOR_FOLLOW_UP }, followUpAt: { $ne: null, $lt: endOfToday } },
      all: {}
    };
    let view = String(req.query.view || (manager ? 'all' : 'mine'));
    if (!views[view] || (!manager && view === 'unassigned')) view = manager ? 'all' : 'mine';

    const filter = { ...base, ...views[view] };
    const callStatus = String(req.query.callStatus || '');
    if (callStatus === 'none') filter.callStatus = { $in: ['', null] };
    else if (STATUS_MAP.has(callStatus)) filter.callStatus = callStatus;
    if (manager && req.query.caller && mongoose.isValidObjectId(req.query.caller)) filter.assignedTo = req.query.caller;
    const q = String(req.query.q || '').trim();
    if (q) {
      const rx = searchRegex(q);
      filter.$or = [{ name: rx }, { phone: rx }, { leadId: rx }, { course: rx }, { city: rx }];
    }

    // Due list: oldest follow-up first; others: newest first
    const sort = view === 'due' ? { followUpAt: 1 } : { createdAt: -1 };

    const [items, total, counts] = await Promise.all([
      Lead.find(filter).select('-calls -latitude -longitude').sort(sort).skip(skip).limit(limit).lean(),
      Lead.countDocuments(filter),
      Promise.all(Object.entries(views).map(async ([k, f]) => {
        if (!manager && k === 'unassigned') return [k, 0];
        return [k, await Lead.countDocuments({ ...base, ...f })];
      }))
    ]);

    // last call (for the row) without sending the whole history
    const lastCalls = await Lead.find({ _id: { $in: items.map((i) => i._id) } }).select({ calls: { $slice: -1 } }).lean();
    const lastMap = new Map(lastCalls.map((l) => [String(l._id), l.calls]));

    return res.json({
      success: true,
      view,
      isManager: manager,
      counts: Object.fromEntries(counts),
      statuses: CALL_STATUSES.map(({ key, label }) => ({ key, label })),
      data: items.map((l) => publicLead({ ...l, calls: lastMap.get(String(l._id)) || [] })),
      total,
      page,
      limit
    });
  } catch (error) {
    console.error('[getCallQueue Error]:', error.message);
    return fail(res, 500, 'Failed to load the call list');
  }
};

// ---------------------------------------------------------------------------
// CALLERS (for the assign dropdown)
// ---------------------------------------------------------------------------
export const listCallers = async (req, res) => {
  try {
    if (!isManager(req)) return res.json({ success: true, data: [] });
    const a = req.access || {};
    const wanted = String(req.query.branch || '').toUpperCase().replace(/[^A-Z]/g, '');
    const code = (a.isOwner || a.branchScope === 'all') ? (wanted || '') : (a.branchCode || getDefaultBranchCode());
    const filter = { isActive: { $ne: false }, role: { $ne: 'Master Admin' } };
    if (code) filter.branchCode = { $in: code === getDefaultBranchCode() ? [code, ''] : [code] };

    const staff = await Admin.find(filter).select('name roleId branchCode').sort({ name: 1 }).lean();
    const roles = await Role.find({ _id: { $in: staff.map((s) => s.roleId).filter(Boolean) } }).select('name key permissions').lean();
    const roleMap = new Map(roles.map((r) => [String(r._id), r]));
    const data = staff
      .map((s) => ({ s, role: s.roleId ? roleMap.get(String(s.roleId)) : null }))
      .filter(({ role }) => (role?.permissions?.leads || []).includes('edit'))
      .map(({ s, role }) => ({ id: s._id, name: s.name, roleName: role?.name || '', isCaller: role?.key === 'caller', branchCode: s.branchCode || '' }))
      .sort((x, y) => Number(y.isCaller) - Number(x.isCaller) || x.name.localeCompare(y.name));
    return res.json({ success: true, data });
  } catch (error) {
    console.error('[listCallers Error]:', error.message);
    return fail(res, 500, 'Failed to load callers');
  }
};

// ---------------------------------------------------------------------------
// ASSIGN
// ---------------------------------------------------------------------------
export const assignLead = async (req, res) => {
  try {
    if (!isManager(req)) return fail(res, 403, 'Only a manager can give leads to callers');
    const lead = await findLead(req);
    if (!lead) return fail(res, 404, 'Lead not found');

    let caller = null;
    const target = req.body?.adminId;
    if (target) {
      if (!mongoose.isValidObjectId(target)) return fail(res, 400, 'Invalid caller');
      caller = await Admin.findOne({ _id: target, isActive: { $ne: false } }).select('name branchCode role').lean();
      if (!caller) return fail(res, 404, 'Caller not found or inactive');
      const callerBranch = (caller.branchCode || '').toUpperCase();
      if (caller.role !== 'Master Admin' && callerBranch && callerBranch !== leadBranch(lead)) {
        return fail(res, 400, `${caller.name} works in branch ${callerBranch}, this lead is in ${leadBranch(lead)}`);
      }
    }
    const before = lead.assignedName || '';
    applyAssignment(lead, caller);
    await lead.save();

    await recordAuditLog({
      action: 'LEAD_ASSIGN', admin: req.admin, targetType: 'Lead', targetId: lead.leadId || lead._id,
      details: { from: before, to: lead.assignedName || '(unassigned)' }, req
    });
    broadcastRealtimeEvent('leads_updated', { type: 'leads_updated' });
    return res.json({ success: true, message: caller ? `Given to ${caller.name}` : 'Lead is now unassigned', data: publicLead(lead.toObject()) });
  } catch (error) {
    console.error('[assignLead Error]:', error.message);
    return fail(res, 500, 'Failed to assign lead');
  }
};

export const autoAssignLeads = async (req, res) => {
  try {
    if (!isManager(req)) return fail(res, 403, 'Only a manager can auto-assign leads');
    const filter = {
      ...requestedBranchFilter(req),
      assignedTo: null,
      status: { $ne: 'Enrolled' },
      callStatus: { $ne: 'not_interested' }
    };
    const leads = await Lead.find(filter).sort({ createdAt: 1 }).limit(500);
    let done = 0;
    const perCaller = {};
    for (const lead of leads) {
      const caller = await pickNextCaller(lead);
      if (!caller) continue;
      applyAssignment(lead, caller);
      await lead.save();
      done += 1;
      perCaller[caller.name] = (perCaller[caller.name] || 0) + 1;
    }
    if (done) {
      await recordAuditLog({ action: 'LEAD_ASSIGN', admin: req.admin, targetType: 'Lead', targetId: 'auto-assign', details: { assigned: done, perCaller }, req });
      broadcastRealtimeEvent('leads_updated', { type: 'leads_updated' });
    }
    const message = leads.length === 0
      ? 'No unassigned leads'
      : done === 0
        ? 'No active Calling Team or Counsellor staff in this branch. Add one in Staff & Access first.'
        : `${done} lead${done === 1 ? '' : 's'} assigned`;
    return res.json({ success: true, message, assigned: done, perCaller });
  } catch (error) {
    console.error('[autoAssignLeads Error]:', error.message);
    return fail(res, 500, 'Failed to auto-assign leads');
  }
};

// ---------------------------------------------------------------------------
// LOG A CALL
// ---------------------------------------------------------------------------
export const logCall = async (req, res) => {
  try {
    const lead = await findLead(req);
    if (!lead) return fail(res, 404, 'Lead not found');
    // Any staff member who can edit leads in this branch may add to the talk history

    const status = String(req.body?.status || '');
    const def = STATUS_MAP.get(status) || null;
    if (status && !def) return fail(res, 400, 'Unknown call result');
    const note = cleanText(String(req.body?.note || '')).slice(0, 500);
    const wantStatus = String(req.body?.leadStatus || '');
    if (wantStatus && !LEAD_STATUSES.includes(wantStatus)) return fail(res, 400, 'Unknown lead status');
    if (!def && !note && !wantStatus) return fail(res, 400, 'Write what the student said, or choose a status');

    let followUpAt = null;
    if (req.body?.followUpAt) {
      followUpAt = new Date(req.body.followUpAt);
      if (Number.isNaN(followUpAt.getTime())) return fail(res, 400, 'Invalid follow-up date');
      if (followUpAt.getTime() < Date.now() - 5 * 60 * 1000) return fail(res, 400, 'Follow-up date cannot be in the past');
    }
    if ((status === 'call_later' || status === 'not_picked') && !followUpAt) {
      // default: try again tomorrow at 11:00 IST
      const tomorrow = new Date(`${istToday()}T11:00:00+05:30`);
      followUpAt = new Date(tomorrow.getTime() + 24 * 3600 * 1000);
    }
    if (status === 'not_interested') followUpAt = null;

    const now = new Date();
    const fromStatus = lead.status || 'New';
    let newStatus = fromStatus;
    if (wantStatus) newStatus = wantStatus;
    else if (def && fromStatus !== 'Enrolled') newStatus = def.leadStatus;
    lead.calls.push({
      at: now, by: myId(req), byName: req.admin?.name || 'Staff', status, note, followUpAt,
      ...(newStatus !== fromStatus ? { fromStatus, leadStatus: newStatus } : {})
    });
    if (lead.calls.length > MAX_HISTORY) lead.calls.splice(0, lead.calls.length - MAX_HISTORY);
    if (def) lead.callStatus = status;
    if (def || req.body?.followUpAt) lead.followUpAt = followUpAt;
    lead.lastCallAt = now;
    lead.callCount = (lead.callCount || 0) + 1;
    lead.status = newStatus;
    // A call by an unassigned manager on an unassigned lead keeps it with them
    if (!lead.assignedTo) applyAssignment(lead, { _id: myId(req), name: req.admin?.name || 'Staff' });
    await lead.save();

    notifyLeadUpdateOnTelegram(lead, {
      fromStatus,
      toStatus: newStatus,
      resultLabel: def?.label,
      note,
      followUpAt: lead.followUpAt,
      byName: req.admin?.name
    });

    await recordAuditLog({
      action: 'LEAD_CALL', admin: req.admin, targetType: 'Lead', targetId: lead.leadId || lead._id,
      details: { status, followUpAt, note: note.slice(0, 80) }, req
    });
    broadcastRealtimeEvent('leads_updated', { type: 'leads_updated' });
    return res.json({ success: true, message: 'Saved', data: publicLead(lead.toObject()) });
  } catch (error) {
    console.error('[logCall Error]:', error.message);
    return fail(res, 500, 'Failed to save the call');
  }
};

export const getCallHistory = async (req, res) => {
  try {
    const lead = await findLead(req).select('leadId name phone assignedTo calls').lean();
    if (!lead) return fail(res, 404, 'Lead not found');
    if (!isManager(req) && String(lead.assignedTo || '') !== String(myId(req))) {
      return fail(res, 403, 'This lead is not assigned to you');
    }
    return res.json({ success: true, data: [...(lead.calls || [])].reverse() });
  } catch (error) {
    console.error('[getCallHistory Error]:', error.message);
    return fail(res, 500, 'Failed to load call history');
  }
};

// ---------------------------------------------------------------------------
// DAILY REPORT
// ---------------------------------------------------------------------------
export const getCallerReport = async (req, res) => {
  try {
    const manager = isManager(req);
    const date = isDateKey(req.query.date) ? req.query.date : istToday();
    const { start, end } = istDayRange(date);
    const base = requestedBranchFilter(req);

    const match = { ...base, 'calls.at': { $gte: start, $lt: end } };
    const rows = await Lead.aggregate([
      { $match: match },
      { $unwind: '$calls' },
      { $match: { 'calls.at': { $gte: start, $lt: end }, ...(manager ? {} : { 'calls.by': myId(req) }) } },
      { $group: { _id: { by: '$calls.by', status: '$calls.status' }, name: { $last: '$calls.byName' }, n: { $sum: 1 }, leads: { $addToSet: '$_id' } } }
    ]);

    const callers = new Map();
    const ensure = (id, name) => {
      const k = String(id || 'unknown');
      if (!callers.has(k)) callers.set(k, { id: id || null, name: name || 'Unknown', calls: 0, leadsCalled: new Set(), byStatus: {}, assignedOpen: 0, dueNow: 0 });
      return callers.get(k);
    };
    for (const r of rows) {
      const c = ensure(r._id.by, r.name);
      c.calls += r.n;
      c.byStatus[r._id.status] = (c.byStatus[r._id.status] || 0) + r.n;
      r.leads.forEach((l) => c.leadsCalled.add(String(l)));
    }

    // Open work per caller (assigned, not enrolled / not interested) and follow-ups due by end of that day
    const openMatch = { ...base, assignedTo: manager ? { $ne: null } : myId(req), status: { $ne: 'Enrolled' }, callStatus: { $ne: 'not_interested' } };
    const open = await Lead.aggregate([
      { $match: openMatch },
      { $group: {
        _id: '$assignedTo',
        name: { $last: '$assignedName' },
        open: { $sum: 1 },
        fresh: { $sum: { $cond: [{ $eq: [{ $ifNull: ['$callStatus', ''] }, ''] }, 1, 0] } },
        due: { $sum: { $cond: [{ $and: [{ $ne: ['$followUpAt', null] }, { $lt: ['$followUpAt', end] }] }, 1, 0] } }
      } }
    ]);
    for (const o of open) {
      const c = ensure(o._id, o.name);
      c.assignedOpen = o.open;
      c.notCalledYet = o.fresh;
      c.dueNow = o.due;
    }

    const data = [...callers.values()]
      .map((c) => ({ ...c, leadsCalled: c.leadsCalled.size, notCalledYet: c.notCalledYet || 0 }))
      .sort((a, b) => b.calls - a.calls || a.name.localeCompare(b.name));
    const totals = data.reduce((t, c) => {
      t.calls += c.calls;
      t.leadsCalled += c.leadsCalled;
      Object.entries(c.byStatus).forEach(([k, v]) => { t.byStatus[k] = (t.byStatus[k] || 0) + v; });
      return t;
    }, { calls: 0, leadsCalled: 0, byStatus: {} });
    const unassigned = manager ? await Lead.countDocuments({ ...base, assignedTo: null, status: { $ne: 'Enrolled' } }) : 0;

    return res.json({
      success: true,
      date,
      statuses: CALL_STATUSES.map(({ key, label }) => ({ key, label })),
      data,
      totals,
      unassigned
    });
  } catch (error) {
    console.error('[getCallerReport Error]:', error.message);
    return fail(res, 500, 'Failed to build the caller report');
  }
};

