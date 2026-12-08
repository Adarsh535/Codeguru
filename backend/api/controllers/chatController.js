/**
 * ============================================================================
 * CONTROLLER: STUDENT <-> STAFF CHAT (chatController.js)
 * ============================================================================
 * One conversation per student (module: chat).
 *  - Students write from the website (/chat) and poll for replies.
 *  - Staff see one thread per student inside their branch reach; a student
 *    outside it does not exist for them (404).
 *  - Opening a conversation marks the other side's messages as read.
 *  - Admin screens get a 'chat_updated' realtime ping (no message content).
 */

import { ChatMessage } from '../../models/Academic.js';
import { Student } from '../../models/Student.js';
import { broadcastRealtimeEvent } from '../../services/realtimeService.js';
import { branchFilter } from '../../services/accessService.js';
import { isId, fail, scope, staffName, searchRegex } from '../../services/opsHelpers.js';
import { isTeacherScoped, teacherStudentIds, maskPhone } from '../../services/teacherScope.js';
import { readChatPhoto, storeChatPhoto, photoIdOf, sendChatPhoto } from '../../services/chatPhotoService.js';

/** Teachers: ids of students in their own batches; everyone else: null (no limit) */
const myStudentIds = async (req) => (isTeacherScoped(req) ? teacherStudentIds(req) : null);
const phoneFor = (req, p) => (isTeacherScoped(req) ? maskPhone(p) : p || '');

const MAX_LEN = 2000;
const PAGE = 100;
const SEND_WINDOW_MS = 60 * 1000;
const SEND_MAX_PER_WINDOW = 20;

// ---------------------------------------------------------------------------
// HELPERS
// ---------------------------------------------------------------------------

/** Keep newlines and tabs; drop other control characters; trim. */
const cleanMessage = (v) => String(typeof v === 'string' ? v : '')
  .replace(/\r\n?/g, '\n')
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F​-‏‪-‮⁦-⁩﻿]/g, '')
  .replace(/\n{4,}/g, '\n\n\n')
  .trim();

/** Text and / or one photo (data URL). A photo may be sent without text. */
const readText = (body) => {
  const text = cleanMessage(body?.text);
  let photo = null;
  if (body?.photo) {
    photo = readChatPhoto(body.photo);
    if (photo.error) return { error: photo.error };
  }
  if (!text && !photo) return { error: 'Message cannot be empty.' };
  if (text.length > MAX_LEN) return { error: `Message is too long (max ${MAX_LEN} characters).` };
  return { text, photo };
};

/** In-memory guard: at most 20 messages a minute per sender key. */
const sendLog = new Map();
const tooFast = (key) => {
  const now = Date.now();
  const recent = (sendLog.get(key) || []).filter((t) => now - t < SEND_WINDOW_MS);
  if (recent.length >= SEND_MAX_PER_WINDOW) {
    sendLog.set(key, recent);
    return true;
  }
  recent.push(now);
  sendLog.set(key, recent);
  if (sendLog.size > 5000) {
    for (const [k, list] of sendLog) if (!list.some((t) => now - t < SEND_WINDOW_MS)) sendLog.delete(k);
  }
  return false;
};

const publicMessage = (m) => ({
  _id: m._id,
  from: m.from,
  text: m.text,
  attachmentUrl: photoIdOf(m.attachmentUrl) ? '' : (m.attachmentUrl || ''),
  photoId: photoIdOf(m.attachmentUrl) || '',
  staffName: m.from === 'staff' ? (m.staffName || 'Code Guru team') : '',
  readByStaff: Boolean(m.readByStaff),
  readByStudent: Boolean(m.readByStudent),
  createdAt: m.createdAt
});

const parseAfter = (v) => {
  if (!v) return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? undefined : d;
};

/** Latest 100 (oldest first) or only those newer than `after`. */
const loadMessages = async (studentRef, after) => {
  if (after) {
    return ChatMessage.find({ studentRef, createdAt: { $gt: after } }).sort({ createdAt: 1, _id: 1 }).limit(500).lean();
  }
  const rows = await ChatMessage.find({ studentRef }).sort({ createdAt: -1, _id: -1 }).limit(PAGE).lean();
  return rows.reverse();
};

const findStudentInReach = async (req, id) => {
  if (!isId(id)) return null;
  const student = await Student.findOne({ _id: id, ...scope(req) }).select('studentId name phone branchCode isActive').lean();
  if (!student) return null;
  const mine = await myStudentIds(req);
  if (mine && !mine.some((s) => String(s) === String(student._id))) return null;
  return student;
};

// ---------------------------------------------------------------------------
// STUDENT (website)
// ---------------------------------------------------------------------------

/** GET /api/chat/me?after=<iso> */
export const getMyChat = async (req, res) => {
  try {
    const after = parseAfter(req.query.after);
    if (after === undefined) return fail(res, 400, 'Invalid "after" time.');
    const studentRef = req.student._id;
    const rows = await loadMessages(studentRef, after);
    const unreadIds = rows.filter((m) => m.from === 'staff' && !m.readByStudent).map((m) => m._id);
    if (unreadIds.length) {
      await ChatMessage.updateMany({ _id: { $in: unreadIds } }, { $set: { readByStudent: true } });
      rows.forEach((m) => { if (m.from === 'staff') m.readByStudent = true; });
    }
    // Older staff messages outside the window also count as seen once the chat is open
    if (!after) await ChatMessage.updateMany({ studentRef, from: 'staff', readByStudent: false }, { $set: { readByStudent: true } });
    return res.json({ success: true, data: rows.map(publicMessage), serverTime: new Date().toISOString() });
  } catch (error) {
    console.error('[getMyChat Error]:', error.message);
    return fail(res, 500, 'Could not load your messages.');
  }
};

/** GET /api/chat/me/unread → staff replies the student has not opened yet */
export const getMyUnread = async (req, res) => {
  try {
    const count = await ChatMessage.countDocuments({ studentRef: req.student._id, from: 'staff', readByStudent: false });
    return res.json({ success: true, count });
  } catch (error) {
    console.error('[getMyUnread Error]:', error.message);
    return fail(res, 500, 'Could not load unread messages.');
  }
};

/** POST /api/chat/me { text } */
export const sendMyMessage = async (req, res) => {
  try {
    const { text, photo, error } = readText(req.body);
    if (error) return fail(res, 400, error);
    const s = req.student;
    if (tooFast(`s:${s._id}`)) return fail(res, 429, 'You are sending messages too fast. Please wait a minute.');
    const attachmentUrl = photo ? await storeChatPhoto({ studentRef: s._id, branchCode: s.branchCode, photo }) : '';
    const msg = await ChatMessage.create({
      studentRef: s._id,
      studentId: s.studentId || '',
      branchCode: (s.branchCode || '').toUpperCase(),
      from: 'student',
      text,
      attachmentUrl,
      readByStaff: false,
      readByStudent: true
    });
    broadcastRealtimeEvent('chat_updated', { studentRef: String(s._id) });
    return res.status(201).json({ success: true, data: publicMessage(msg.toObject()) });
  } catch (error) {
    console.error('[sendMyMessage Error]:', error.message);
    return fail(res, 500, 'Could not send your message.');
  }
};

// ---------------------------------------------------------------------------
// STAFF (admin panel)
// ---------------------------------------------------------------------------

/** Pipeline: one row per student (in reach) with last message + unread count. */
const threadPipeline = (req, { unreadOnly = false, only = null } = {}) => {
  const pipe = [
    { $sort: { studentRef: 1, createdAt: -1 } },
    {
      $group: {
        _id: '$studentRef',
        lastText: { $first: '$text' },
        lastFrom: { $first: '$from' },
        lastAt: { $first: '$createdAt' },
        lastStaffName: { $first: '$staffName' },
        total: { $sum: 1 },
        unread: { $sum: { $cond: [{ $and: [{ $eq: ['$from', 'student'] }, { $eq: ['$readByStaff', false] }] }, 1, 0] } }
      }
    },
    { $lookup: { from: Student.collection.name, localField: '_id', foreignField: '_id', as: 'student' } },
    { $unwind: '$student' },
    { $match: branchFilter(req.access, 'student.branchCode') }
  ];
  if (only) pipe.push({ $match: { _id: { $in: only } } });
  if (unreadOnly) pipe.push({ $match: { unread: { $gt: 0 } } });
  return pipe;
};

/** GET /api/chat/threads?q=&unread=1 */
export const listThreads = async (req, res) => {
  try {
    const pipe = threadPipeline(req, { unreadOnly: req.query.unread === '1' || req.query.unread === 'true', only: await myStudentIds(req) });
    if (req.query.q) {
      const rx = searchRegex(req.query.q);
      pipe.push({ $match: { $or: [{ 'student.name': rx }, { 'student.studentId': rx }, { 'student.phone': rx }] } });
    }
    pipe.push({ $sort: { lastAt: -1 } }, { $limit: 300 });
    const rows = await ChatMessage.aggregate(pipe);
    return res.json({
      success: true,
      data: rows.map((r) => ({
        studentRef: r._id,
        name: r.student.name,
        studentId: r.student.studentId || '',
        phone: phoneFor(req, r.student.phone),
        branchCode: r.student.branchCode || '',
        lastText: String(r.lastText || 'Photo').slice(0, 160),
        lastFrom: r.lastFrom,
        lastAt: r.lastAt,
        lastStaffName: r.lastStaffName || '',
        total: r.total,
        unread: r.unread
      }))
    });
  } catch (error) {
    console.error('[listThreads Error]:', error.message);
    return fail(res, 500, 'Could not load conversations.');
  }
};

/** Unread student messages in the caller's reach: totals plus the newest conversations */
export const chatUnreadSummary = async (req, top = 5) => {
  const pipe = [{ $match: { from: 'student', readByStaff: false } }, ...threadPipeline(req, { only: await myStudentIds(req) })];
  pipe.push({ $sort: { lastAt: -1 } });
  const rows = await ChatMessage.aggregate(pipe);
  return {
    count: rows.reduce((s, r) => s + r.unread, 0),
    threads: rows.length,
    latest: rows.slice(0, top).map((r) => ({
      studentRef: r._id,
      name: r.student.name,
      studentId: r.student.studentId || '',
      lastText: String(r.lastText || 'Photo').slice(0, 120),
      lastAt: r.lastAt,
      unread: r.unread
    }))
  };
};

/** GET /api/chat/unread-count → { count: unread messages, threads: conversations with unread } */
export const unreadCount = async (req, res) => {
  try {
    const { count, threads } = await chatUnreadSummary(req, 0);
    return res.json({ success: true, count, threads });
  } catch (error) {
    console.error('[unreadCount Error]:', error.message);
    return fail(res, 500, 'Could not load unread count.');
  }
};

/** GET /api/chat/threads/:studentRef?after= */
export const getThread = async (req, res) => {
  try {
    const student = await findStudentInReach(req, req.params.studentRef);
    if (!student) return fail(res, 404, 'Student not found.');
    const after = parseAfter(req.query.after);
    if (after === undefined) return fail(res, 400, 'Invalid "after" time.');
    const rows = await loadMessages(student._id, after);
    const marked = await ChatMessage.updateMany(
      { studentRef: student._id, from: 'student', readByStaff: false },
      { $set: { readByStaff: true } }
    );
    rows.forEach((m) => { if (m.from === 'student') m.readByStaff = true; });
    if (marked.modifiedCount) broadcastRealtimeEvent('chat_updated', { studentRef: String(student._id) });
    return res.json({
      success: true,
      student: { _id: student._id, name: student.name, studentId: student.studentId || '', phone: phoneFor(req, student.phone), branchCode: student.branchCode || '' },
      data: rows.map(publicMessage),
      serverTime: new Date().toISOString()
    });
  } catch (error) {
    console.error('[getThread Error]:', error.message);
    return fail(res, 500, 'Could not load the conversation.');
  }
};

/** POST /api/chat/threads/:studentRef { text } */
export const sendStaffMessage = async (req, res) => {
  try {
    const student = await findStudentInReach(req, req.params.studentRef);
    if (!student) return fail(res, 404, 'Student not found.');
    const { text, photo, error } = readText(req.body);
    if (error) return fail(res, 400, error);
    if (tooFast(`a:${req.admin._id}`)) return fail(res, 429, 'Sending too fast. Please wait a minute.');
    const attachmentUrl = photo ? await storeChatPhoto({ studentRef: student._id, branchCode: student.branchCode, photo }) : '';
    const msg = await ChatMessage.create({
      studentRef: student._id,
      studentId: student.studentId || '',
      branchCode: (student.branchCode || '').toUpperCase(),
      from: 'staff',
      staffId: req.admin._id,
      staffName: staffName(req),
      text,
      attachmentUrl,
      readByStaff: true,
      readByStudent: false
    });
    // Replying means staff has seen the student's messages
    await ChatMessage.updateMany({ studentRef: student._id, from: 'student', readByStaff: false }, { $set: { readByStaff: true } });
    broadcastRealtimeEvent('chat_updated', { studentRef: String(student._id) });
    return res.status(201).json({ success: true, data: publicMessage(msg.toObject()) });
  } catch (error) {
    console.error('[sendStaffMessage Error]:', error.message);
    return fail(res, 500, 'Could not send the message.');
  }
};

/** GET /api/chat/students?q= → students in reach to start a new conversation */
export const searchChatStudents = async (req, res) => {
  try {
    const filter = { ...scope(req) };
    const mine = await myStudentIds(req);
    if (mine) filter._id = { $in: mine };
    if (req.query.q) {
      const rx = searchRegex(req.query.q);
      filter.$or = mine ? [{ name: rx }, { studentId: rx }] : [{ name: rx }, { studentId: rx }, { phone: rx }];
    }
    const rows = await Student.find(filter).select('studentId name phone branchCode').sort({ createdAt: -1 }).limit(20).lean();
    return res.json({ success: true, data: rows.map((s) => ({ ...s, phone: phoneFor(req, s.phone) })) });
  } catch (error) {
    console.error('[searchChatStudents Error]:', error.message);
    return fail(res, 500, 'Could not search students.');
  }
};


// ---------------------------------------------------------------------------
// PHOTOS (private; only inside the student's own chat)
// ---------------------------------------------------------------------------

/** GET /api/chat/me/photos/:id */
export const getMyChatPhoto = async (req, res) => {
  try {
    return await sendChatPhoto(res, { photoId: req.params.id, studentRef: req.student._id });
  } catch (error) {
    console.error('[getMyChatPhoto Error]:', error.message);
    return fail(res, 500, 'Could not load the photo.');
  }
};

/** GET /api/chat/threads/:studentRef/photos/:id */
export const getThreadPhoto = async (req, res) => {
  try {
    const student = await findStudentInReach(req, req.params.studentRef);
    if (!student) return fail(res, 404, 'Photo not found.');
    return await sendChatPhoto(res, { photoId: req.params.id, studentRef: student._id });
  } catch (error) {
    console.error('[getThreadPhoto Error]:', error.message);
    return fail(res, 500, 'Could not load the photo.');
  }
};
