/**
 * ROUTES: /api/attendance  (module: attendance)
 * Student route (/me) is registered before any /:id route.
 */
import express from 'express';
import { adminCan, requireStudent } from '../../middleware/authMiddleware.js';
import {
  listAttendanceBatches,
  getSheet,
  saveSheet,
  getReport,
  listAuditQueue,
  auditRecord,
  getMyAttendance
} from '../controllers/attendanceController.js';
import { getPunchToday, punchIn, punchOut, getPunchSelfie } from '../controllers/studentPunchController.js';
import { listMyLeaves, applyLeave, cancelMyLeave, listLeaves, decideLeave } from '../controllers/leaveController.js';

const router = express.Router();

// Student
router.get('/me', requireStudent, getMyAttendance);
// Student self punch-in (GPS inside branch radius + selfie) → audit queue
router.get('/me/punch', requireStudent, getPunchToday);
router.post('/me/punch-in', requireStudent, punchIn);
router.post('/me/punch-out', requireStudent, punchOut);
// Student leave requests
router.get('/me/leaves', requireStudent, listMyLeaves);
router.post('/me/leaves', requireStudent, applyLeave);
router.post('/me/leaves/:id/cancel', requireStudent, cancelMyLeave);

// Staff
router.get('/batches', ...adminCan('attendance', 'view'), listAttendanceBatches);
router.get('/sheet', ...adminCan('attendance', 'view'), getSheet);
router.put('/sheet', ...adminCan('attendance', 'add'), saveSheet);
router.get('/report', ...adminCan('attendance', 'view'), getReport);
router.get('/audit', ...adminCan('attendance', 'view'), listAuditQueue);
router.get('/leaves', ...adminCan('attendance', 'view'), listLeaves);
router.post('/leaves/:id/decide', ...adminCan('attendance', 'edit'), decideLeave);
router.post('/:id/audit', ...adminCan('attendance', 'edit'), auditRecord);
router.get('/:id/selfie', ...adminCan('attendance', 'view'), getPunchSelfie);

export default router;
