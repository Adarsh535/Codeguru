/**
 * ============================================================================
 * API ROUTER: STUDENT <-> STAFF CHAT (chatRoutes.js)
 * ============================================================================
 * Mounted at /api/chat.
 *   Student (website, cg_token cookie): /me
 *   Staff (module: chat):               /threads, /unread-count, /students
 */

import express from 'express';
import { adminCan, requireStudent } from '../../middleware/authMiddleware.js';
import {
  getMyChat,
  getMyUnread,
  sendMyMessage,
  listThreads,
  unreadCount,
  getThread,
  sendStaffMessage,
  searchChatStudents,
  getMyChatPhoto,
  getThreadPhoto
} from '../controllers/chatController.js';

const router = express.Router();

// Student
router.get('/me', requireStudent, getMyChat);
router.get('/me/unread', requireStudent, getMyUnread);
router.post('/me', requireStudent, sendMyMessage);
router.get('/me/photos/:id', requireStudent, getMyChatPhoto);

// Staff
router.get('/unread-count', ...adminCan('chat', 'view'), unreadCount);
router.get('/students', ...adminCan('chat', 'view'), searchChatStudents);
router.get('/threads', ...adminCan('chat', 'view'), listThreads);
router.get('/threads/:studentRef', ...adminCan('chat', 'view'), getThread);
router.post('/threads/:studentRef', ...adminCan('chat', 'add'), sendStaffMessage);
router.get('/threads/:studentRef/photos/:id', ...adminCan('chat', 'view'), getThreadPhoto);

export default router;
