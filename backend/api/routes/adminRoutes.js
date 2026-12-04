/**
 * ============================================================================
 * API ROUTER: ADMIN ROUTES (adminRoutes.js)
 * ============================================================================
 * Mounted behind `requireAdmin` (see api/index.js and server.js). Each route
 * also checks the caller's module permission (requirePermission).
 */

import express from 'express';
import { getAdminDashboardStats } from '../controllers/adminController.js';
import { getSettings, updateSettings } from '../controllers/settingsController.js';
import { getCourses, addCourse, updateCourse, deleteCourse } from '../controllers/courseController.js';
import { listStudents, getStudent, updateStudent } from '../controllers/adminStudentController.js';
import {
  getMyAccess,
  listBranchesAdmin,
  createBranch,
  updateBranch,
  listRoles,
  createRole,
  updateRole,
  deleteRole,
  listStaff,
  createStaff,
  updateStaff,
  listAuditLogs
} from '../controllers/accessController.js';
import { requirePermission as allow } from '../../middleware/authMiddleware.js';

const router = express.Router();

// Who am I + what may I do (sidebar, buttons)
router.get('/me', getMyAccess);

// Dashboard summary counts (every staff member)
router.get('/dashboard', getAdminDashboardStats);

// Students (registered with WhatsApp OTP)
router.get('/students', allow('students', 'view'), listStudents);
router.get('/students/:id', allow('students', 'view'), getStudent);
router.put('/students/:id', allow('students', 'edit'), updateStudent);

// Branches
router.get('/branches', allow('branches', 'view'), listBranchesAdmin);
router.post('/branches', allow('branches', 'add'), createBranch);
router.put('/branches/:id', allow('branches', 'edit'), updateBranch);

// Roles & staff
router.get('/roles', allow('staff', 'view'), listRoles);
router.post('/roles', allow('staff', 'add'), createRole);
router.put('/roles/:id', allow('staff', 'edit'), updateRole);
router.delete('/roles/:id', allow('staff', 'delete'), deleteRole);
router.get('/staff', allow('staff', 'view'), listStaff);
router.post('/staff', allow('staff', 'add'), createStaff);
router.put('/staff/:id', allow('staff', 'edit'), updateStaff);

// Audit trail (kisne, kya, kab)
router.get('/audit-logs', allow('audit', 'view'), listAuditLogs);

// Website settings
router.get('/settings', getSettings);
router.put('/settings', allow('website', 'edit'), updateSettings);

// Course catalog
router.get('/courses', getCourses);
router.post('/courses', allow('courses', 'add'), addCourse);
router.put('/courses/:id', allow('courses', 'edit'), updateCourse);
router.delete('/courses/:id', allow('courses', 'delete'), deleteCourse);

/**
 * Catch-all: unknown /admin/* subroutes must 404 (never fake a 200 success).
 */
router.all('/*', (req, res) => {
  res.status(404).json({
    success: false,
    message: 'Admin endpoint not found',
    path: req.originalUrl || req.path
  });
});

export default router;
