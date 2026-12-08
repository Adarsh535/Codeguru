/**
 * ============================================================================
 * CONTROLLER: STAFF WORK QUEUE / NOTIFICATIONS (notificationsController.js)
 * ============================================================================
 * GET /api/admin/notifications/summary
 * "What needs doing now", built live from the records: admissions waiting for
 * approval, overdue fees, attendance to check, new leads, unread student chat,
 * open salary questions and leave requests. Each group is sent only when the
 * caller may view that module, and only for their branch (teachers: their own
 * batches and students). Nothing is stored: an item leaves the list once it is
 * handled, so there is no separate "mark as read".
 */

import { Admission, Attendance } from '../../models/Academic.js';
import { Lead } from '../../models/Lead.js';
import { Payslip } from '../../models/Payroll.js';
import { can } from '../../services/accessService.js';
import { scope, fail } from '../../services/opsHelpers.js';
import { isTeacherScoped, teacherBatchIds } from '../../services/teacherScope.js';
import { loadDues } from './financeController.js';
import { chatUnreadSummary } from './chatController.js';
import { idCardRequestsGroup } from './idCardController.js';

const TOP = 5;

const admissionsGroup = async (req) => {
  const filter = { ...scope(req), status: 'pending' };
  const [count, rows] = await Promise.all([
    Admission.countDocuments(filter),
    Admission.find(filter).sort({ createdAt: -1 }).limit(TOP).select('studentName studentId courseName createdAt').lean()
  ]);
  return {
    key: 'admissions', tab: 'crm-admissions', tone: 'amber',
    title: 'Admissions waiting for approval', action: 'Approve or reject',
    count,
    items: rows.map((a) => ({ id: String(a._id), title: a.studentName || 'Student', sub: a.courseName, at: a.createdAt }))
  };
};

const feesGroup = async (req) => {
  const dues = (await loadDues(req)).filter((d) => d.overdue > 0).sort((a, b) => b.overdue - a.overdue);
  return {
    key: 'fees', tab: 'finance-payments', tone: 'rose',
    title: 'Fees overdue', action: 'Call the student or take payment',
    count: dues.length,
    amount: dues.reduce((s, d) => s + d.overdue, 0),
    items: dues.slice(0, TOP).map((d) => ({
      id: String(d.admissionId),
      title: d.studentName || 'Student',
      sub: `${d.courseName || ''} · ₹${Number(d.overdue).toLocaleString('en-IN')} overdue`,
      at: d.lastPaidOn || d.approvedAt
    }))
  };
};

const attendanceGroup = async (req) => {
  const filter = { ...scope(req), auditStatus: { $in: ['pending', 'query'] } };
  if (isTeacherScoped(req)) filter.batchId = { $in: await teacherBatchIds(req) };
  const [count, rows] = await Promise.all([
    Attendance.countDocuments(filter),
    Attendance.find(filter).sort({ createdAt: -1 }).limit(TOP).select('studentName date status auditStatus flags createdAt').lean()
  ]);
  return {
    key: 'attendance', tab: 'academic-attendance', tone: 'indigo',
    title: 'Attendance to check', action: 'Approve punch-ins and answer queries',
    count,
    items: rows.map((r) => ({
      id: String(r._id),
      title: r.studentName || 'Student',
      sub: `${r.date} · ${r.status}${r.auditStatus === 'query' ? ' · query' : ''}${r.flags?.length ? ' · flagged' : ''}`,
      at: r.createdAt
    }))
  };
};

const leadsGroup = async (req) => {
  const filter = { ...scope(req), status: 'New' };
  const [count, rows] = await Promise.all([
    Lead.countDocuments(filter),
    Lead.find(filter).sort({ createdAt: -1 }).limit(TOP).select('name course createdAt').lean()
  ]);
  return {
    key: 'leads', tab: 'leads', tone: 'blue',
    title: 'New leads not contacted', action: 'Call and update the status',
    count,
    items: rows.map((l) => ({ id: String(l._id), title: l.name || 'Visitor', sub: l.course || '', at: l.createdAt }))
  };
};

const chatGroup = async (req) => {
  const c = await chatUnreadSummary(req, TOP);
  return {
    key: 'chat', tab: 'crm-communication', tone: 'emerald',
    title: 'Unread student messages', action: 'Reply in Student Chat',
    count: c.count,
    threads: c.threads,
    items: c.latest.map((t) => ({ id: String(t.studentRef), title: `${t.name}${t.unread > 1 ? ` (${t.unread})` : ''}`, sub: t.lastText, at: t.lastAt }))
  };
};

const salaryGroup = async (req) => {
  const filter = { ...scope(req), 'query.open': true };
  const [count, rows] = await Promise.all([
    Payslip.countDocuments(filter),
    Payslip.find(filter).sort({ 'query.at': -1 }).limit(TOP).select('name month query.text query.at').lean()
  ]);
  return {
    key: 'salary', tab: 'salary', tone: 'violet',
    title: 'Salary questions from staff', action: 'Reply on the salary slip',
    count,
    items: rows.map((p) => ({ id: String(p._id), title: `${p.name || 'Staff'} · ${p.month}`, sub: String(p.query?.text || '').slice(0, 120), at: p.query?.at }))
  };
};

// Leave requests join this list once the leave module is in (see leaveGroup below)
let leaveGroup = null;
export const registerLeaveGroup = (fn) => { leaveGroup = fn; };

export const getNotificationSummary = async (req, res) => {
  try {
    const a = req.access;
    const teacher = isTeacherScoped(req);
    const jobs = [
      !teacher && can(a, 'admissions', 'view') && admissionsGroup(req),
      !teacher && can(a, 'finance', 'view') && feesGroup(req),
      can(a, 'attendance', 'view') && attendanceGroup(req),
      can(a, 'attendance', 'view') && leaveGroup && leaveGroup(req),
      !teacher && can(a, 'leads', 'view') && leadsGroup(req),
      can(a, 'chat', 'view') && chatGroup(req),
      !teacher && can(a, 'payroll', 'view') && salaryGroup(req),
      a?.isOwner && idCardRequestsGroup()
    ].filter(Boolean);

    const settled = await Promise.allSettled(jobs);
    const groups = [];
    for (const s of settled) {
      if (s.status === 'fulfilled' && s.value) groups.push(s.value);
      else if (s.status === 'rejected') console.error('[notifications group Error]:', s.reason?.message);
    }
    const total = groups.reduce((sum, g) => sum + (g.count || 0), 0);
    return res.json({ success: true, data: { total, groups, at: new Date().toISOString() } });
  } catch (error) {
    console.error('[getNotificationSummary Error]:', error.message);
    return fail(res, 500, 'Could not load notifications');
  }
};
