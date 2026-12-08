/**
 * ============================================================================
 * API ROUTER: ADMIN ROUTES (adminRoutes.js)
 * ============================================================================
 * Mounted behind `requireAdmin` (see api/index.js and server.js). Each route
 * also checks the caller's module permission (requirePermission).
 */

import express from 'express';
import { getAdminDashboardStats } from '../controllers/adminController.js';
import { getDashboardSummary } from '../controllers/dashboardController.js';
import { getNotificationSummary } from '../controllers/notificationsController.js';
import { getSyllabusOverview } from '../controllers/syllabusController.js';
import { getAnalyticsOverview, listReports, getReport } from '../controllers/reportsController.js';
import { getBackupSummary, downloadBackup } from '../controllers/backupController.js';
import { getMyTwoFactor, startTwoFactorSetup, enableTwoFactor, disableTwoFactor, regenerateBackupCodes, listStaffTwoFactor, resetStaffTwoFactor } from '../controllers/twoFactorController.js';
import { getMessagingStatus, sendAdmissionWelcome, listFeeReminders, sendFeeReminders, getMessageLog, previewBroadcast, sendBroadcast } from '../controllers/messagingController.js';
import { getStudentPhotoAdmin, setStudentPhotoLock } from '../controllers/portalController.js';
import { getSettings, updateSettings } from '../controllers/settingsController.js';
import { getCourses, addCourse, updateCourse, deleteCourse } from '../controllers/courseController.js';
import { listStudents, getStudent, updateStudent, deleteStudent } from '../controllers/adminStudentController.js';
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
  updateStaff, deleteStaff, getStaffLogin,
  listAuditLogs
} from '../controllers/accessController.js';
import { requirePermission as allow } from '../../middleware/authMiddleware.js';
import {
  getMyIdCard, getMyIdCardPhoto, applyMyIdCard, listIdCards, getIdCard, getIdCardPhoto,
  approveIdCard, rejectIdCard, revokeIdCard, listStudentCards, getStudentIdCard
} from '../controllers/idCardController.js';

const router = express.Router();

// Who am I + what may I do (sidebar, buttons)
router.get('/me', getMyAccess);

// Dashboard summary counts (every staff member)
router.get('/dashboard', getAdminDashboardStats);
// Real numbers for the dashboard cards (each block only with that module's view right)
router.get('/dashboard/summary', getDashboardSummary);
// Work queue: each group checks its own module permission
router.get('/notifications/summary', getNotificationSummary);
// Read-only syllabus + batch topic coverage (courses are edited in the website course manager)
router.get('/syllabus', allow('courses', 'view'), getSyllabusOverview);
// Analytics + downloadable reports (each block / report checks its own module right)
router.get('/analytics/overview', getAnalyticsOverview);
router.get('/reports', listReports);
router.get('/reports/:key', getReport);
// Database backup (Master Admin only, checked in the controller)
router.get('/backup/summary', getBackupSummary);
router.get('/backup/download', downloadBackup);

// ID cards: every staff member applies for their own; the Master Admin approves (checked in the controller)
router.get('/id-card/me', getMyIdCard);
router.get('/id-card/me/photo', getMyIdCardPhoto);
router.post('/id-card/me', applyMyIdCard);
router.get('/id-cards/students', listStudentCards);
router.get('/id-cards/students/:id', getStudentIdCard);
router.get('/id-cards', listIdCards);
router.get('/id-cards/:id', getIdCard);
router.get('/id-cards/:id/photo', getIdCardPhoto);
router.post('/id-cards/:id/approve', approveIdCard);
router.post('/id-cards/:id/reject', rejectIdCard);
router.post('/id-cards/:id/revoke', revokeIdCard);

// 2-step login: every staff member for their own account; owner sees / resets staff
router.get('/security/2fa', getMyTwoFactor);
router.post('/security/2fa/setup', startTwoFactorSetup);
router.post('/security/2fa/enable', enableTwoFactor);
router.post('/security/2fa/disable', disableTwoFactor);
router.post('/security/2fa/backup-codes', regenerateBackupCodes);
router.get('/security/2fa/staff', listStaffTwoFactor);
router.post('/security/2fa/staff/:id/reset', resetStaffTwoFactor);
// WhatsApp messages: welcome, fee reminders, broadcast, log
router.get('/messages/status', getMessagingStatus);
router.post('/messages/welcome/:admissionId', allow('admissions', 'edit'), sendAdmissionWelcome);
router.get('/messages/fee-reminders', allow('finance', 'view'), listFeeReminders);
router.post('/messages/fee-reminders', allow('finance', 'add'), sendFeeReminders);
router.get('/messages/log', getMessageLog);
router.post('/messages/broadcast/preview', previewBroadcast);
router.post('/messages/broadcast', sendBroadcast);

// Students (registered with WhatsApp OTP)
router.get('/students', allow('students', 'view'), listStudents);
router.get('/students/:id', allow('students', 'view'), getStudent);
router.get('/students/:id/photo', allow('students', 'view'), getStudentPhotoAdmin);
router.put('/students/:id/photo', allow('students', 'edit'), setStudentPhotoLock);
router.put('/students/:id', allow('students', 'edit'), updateStudent);
router.delete('/students/:id', allow('students', 'delete'), deleteStudent);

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
router.delete('/staff/:id', allow('staff', 'delete'), deleteStaff);
router.get('/staff/:id/password', allow('staff', 'view'), getStaffLogin);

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
