/**
 * ============================================================================
 * API ROUTER: AUTHENTICATION ROUTES (authRoutes.js)
 * ============================================================================
 * Defines REST API endpoints for Master Admin and Student authentication.
 * Hardened with RBAC, secure cryptographic token management, and cookies.
 */

import express from 'express';
import {
  loginAdmin,
  updateCredentials,
  logoutUser,
  getCsrfToken
} from '../controllers/authController.js';
import {
  sendStudentOtp,
  verifyStudentOtp,
  getStudentMe,
  updateStudentProfile,
  logoutStudent
} from '../controllers/studentAuthController.js';
import { requireAdmin, requireStudent, requireJson } from '../../middleware/authMiddleware.js';
import { authLimiter, otpLimiter, otpVerifyLimiter } from '../../middleware/rateLimiter.js';

const router = express.Router();

/**
 * @api    GET /api/auth/csrf-token
 * @desc    Provides anti-CSRF token
 * @access Public
 */
router.get('/csrf-token', getCsrfToken);

/**
 * @api    POST /api/auth/login
 * @desc   Authenticates master admin user against MongoDB admins collection
 * @access Public (Rate limited: 5/15min)
 */
router.post('/login', authLimiter, loginAdmin);

/**
 * @api    POST /api/auth/update-credentials
 * @desc   Updates master admin email address or password
 * @access Admin Private (Strict Master Admin JWT required)
 */
router.post('/update-credentials', requireAdmin, updateCredentials);

/**
 * Student login / registration with mobile number + WhatsApp OTP.
 * First verification creates the student and issues the Code Guru ID.
 */
router.post('/student/send-otp', requireJson, otpLimiter, sendStudentOtp);
router.post('/student/verify-otp', requireJson, otpVerifyLimiter, verifyStudentOtp);
router.get('/student/me', requireStudent, getStudentMe);
router.put('/student/profile', requireJson, requireStudent, updateStudentProfile);
router.post('/student/logout', logoutStudent);

/**
 * @api    POST /api/auth/logout
 * @desc   Clears authentication cookies and logs user out
 * @access Public
 */
router.post('/logout', logoutUser);

export default router;
