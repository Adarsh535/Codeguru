/**
 * API ROUTER: DAILY WORK REPORTS (dailyReportRoutes.js)
 * Every logged-in staff member may send their own report; who may read
 * everyone's is checked in the controller (Master Admin / Staff & Access view).
 */
import express from 'express';
import { requireAdmin } from '../../middleware/authMiddleware.js';
import { submitDailyReport, getMyDailyReports, listDailyReports, markDailyReportSeen } from '../controllers/dailyReportController.js';

const router = express.Router();

router.use(requireAdmin);
router.post('/', submitDailyReport);
router.get('/mine', getMyDailyReports);
router.get('/', listDailyReports);
router.put('/:id/seen', markDailyReportSeen);

export default router;
