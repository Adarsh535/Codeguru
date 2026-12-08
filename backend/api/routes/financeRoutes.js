/**
 * ============================================================================
 * ROUTES: FEES & FINANCE (/api/finance)
 * ============================================================================
 * Mounted behind requireJson. Staff routes need the `finance` permission and
 * are branch-scoped in the controller; /me is the student's own fee view.
 */

import express from 'express';
import { adminCan, requireStudent } from '../../middleware/authMiddleware.js';
import {
  listDues,
  studentFinance,
  createPayment,
  cancelPayment,
  listPayments,
  getReceipt,
  gstReport,
  listExpenses,
  createExpense,
  deleteExpense,
  financeSummary,
  myFinance,
  myReceipt,
  exportDues,
  myPaymentConfig,
  createOnlinePaymentOrder,
  verifyOnlinePayment
} from '../controllers/financeController.js';

const router = express.Router();

// Student (registered before any /:id route)
router.get('/me', requireStudent, myFinance);
router.get('/me/receipts/:id', requireStudent, myReceipt);
router.get('/me/pay/config', requireStudent, myPaymentConfig);
router.post('/me/pay/order', requireStudent, createOnlinePaymentOrder);
router.post('/me/pay/verify', requireStudent, verifyOnlinePayment);

// Staff
router.get('/summary', ...adminCan('finance', 'view'), financeSummary);
router.get('/dues', ...adminCan('finance', 'view'), listDues);
router.get('/dues/export', ...adminCan('finance', 'view'), exportDues);
router.get('/student/:studentRef', ...adminCan('finance', 'view'), studentFinance);
router.get('/gst-report', ...adminCan('finance', 'view'), gstReport);

router.get('/payments', ...adminCan('finance', 'view'), listPayments);
router.post('/payments', ...adminCan('finance', 'add'), createPayment);
router.get('/payments/:id/receipt', ...adminCan('finance', 'view'), getReceipt);
router.post('/payments/:id/cancel', ...adminCan('finance', 'delete'), cancelPayment);

router.get('/expenses', ...adminCan('finance', 'view'), listExpenses);
router.post('/expenses', ...adminCan('finance', 'add'), createExpense);
router.delete('/expenses/:id', ...adminCan('finance', 'delete'), deleteExpense);

export default router;
