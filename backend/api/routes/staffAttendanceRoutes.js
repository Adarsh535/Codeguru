/**
 * API ROUTER: STAFF ATTENDANCE (staffAttendanceRoutes.js)
 * Every logged-in staff member marks their own attendance; who may see or
 * correct everyone's is checked in the controller.
 */
import express from 'express';
import { requireAdmin } from '../../middleware/authMiddleware.js';
import {
  getMyAttendance, checkIn, checkOut, getDayBoard, getMonthSheet,
  correctAttendance, getAttendanceConfig, updateAttendanceConfig
} from '../controllers/staffAttendanceController.js';

const router = express.Router();
router.use(requireAdmin);
router.get('/me', getMyAttendance);
router.post('/check-in', checkIn);
router.post('/check-out', checkOut);
router.get('/day', getDayBoard);
router.get('/month', getMonthSheet);
router.get('/config', getAttendanceConfig);
router.put('/config', updateAttendanceConfig);
router.put('/:adminId/:day', correctAttendance);

export default router;
