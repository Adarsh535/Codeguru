/**
 * API ROUTER: STAFF SALARY / PAYROLL (payrollRoutes.js)   mounted at /api/payroll
 * "Staff Salary" permission for the admin side; /me and own slip / advance receipts for every staff member.
 */
import express from 'express';
import { adminCan, requireAdmin } from '../../middleware/authMiddleware.js';
import {
  getConfig, updateConfig, listStaffSalaries, saveSalaryProfile, getMonth, generateMonth,
  updateSlip, approveSlip, reopenSlip, deleteSlip, paySlip, deletePayment, replyQuery,
  listAdvances, giveAdvance, deleteAdvance, getSlip, getAdvance, getMySalary, askQuery
} from '../controllers/payrollController.js';

const router = express.Router();

// Every staff member: own salary
router.get('/me', requireAdmin, getMySalary);
router.post('/me/slips/:id/query', requireAdmin, askQuery);

router.get('/config', ...adminCan('payroll', 'view'), getConfig);
router.put('/config', ...adminCan('payroll', 'edit'), updateConfig);
router.get('/staff', ...adminCan('payroll', 'view'), listStaffSalaries);
router.put('/staff/:adminId', ...adminCan('payroll', 'edit'), saveSalaryProfile);
router.get('/month', ...adminCan('payroll', 'view'), getMonth);
router.post('/month/generate', ...adminCan('payroll', 'add'), generateMonth);

// Own slip or payroll:view (checked inside)
router.get('/slips/:id', requireAdmin, getSlip);
router.put('/slips/:id', ...adminCan('payroll', 'edit'), updateSlip);
router.delete('/slips/:id', ...adminCan('payroll', 'delete'), deleteSlip);
router.post('/slips/:id/approve', ...adminCan('payroll', 'edit'), approveSlip);
router.post('/slips/:id/reopen', ...adminCan('payroll', 'edit'), reopenSlip);
router.post('/slips/:id/pay', ...adminCan('payroll', 'edit'), paySlip);
router.delete('/slips/:id/payments/:paymentId', ...adminCan('payroll', 'delete'), deletePayment);
router.post('/slips/:id/reply', ...adminCan('payroll', 'edit'), replyQuery);

router.get('/advances', ...adminCan('payroll', 'view'), listAdvances);
router.post('/advances', ...adminCan('payroll', 'add'), giveAdvance);
router.get('/advances/:id', requireAdmin, getAdvance);
router.delete('/advances/:id', ...adminCan('payroll', 'delete'), deleteAdvance);

export default router;
