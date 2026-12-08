/**
 * ============================================================================
 * API ROUTER: COUNSELLING & ADMISSION (admissionRoutes.js)   mounted at /api/admissions
 * ============================================================================
 * All routes need the "admissions" permission; approve/reject/cancel need "edit".
 */

import express from 'express';
import { adminCan } from '../../middleware/authMiddleware.js';
import {
  searchStudents, addStudentForAdmission, listAdmissions, getAdmission, createAdmission, updateAdmission,
  approveAdmission, rejectAdmission, cancelAdmission, adjustAdmissionFee
} from '../controllers/admissionController.js';

const router = express.Router();

router.get('/meta/students', ...adminCan('admissions', 'view'), searchStudents);
router.post('/meta/students', ...adminCan('admissions', 'add'), addStudentForAdmission);

router.get('/', ...adminCan('admissions', 'view'), listAdmissions);
router.post('/', ...adminCan('admissions', 'add'), createAdmission);
router.get('/:id', ...adminCan('admissions', 'view'), getAdmission);
router.put('/:id', ...adminCan('admissions', 'edit'), updateAdmission);
router.post('/:id/approve', ...adminCan('admissions', 'edit'), approveAdmission);
router.post('/:id/reject', ...adminCan('admissions', 'edit'), rejectAdmission);
router.post('/:id/cancel', ...adminCan('admissions', 'edit'), cancelAdmission);
router.post('/:id/adjust-fee', ...adminCan('admissions', 'edit'), adjustAdmissionFee);

export default router;
