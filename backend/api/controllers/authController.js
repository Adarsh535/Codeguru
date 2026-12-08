/**
 * ============================================================================
 * CONTROLLER: AUTHENTICATION CONTROLLER (authController.js)
 * ============================================================================
 * Hardened Admin & Student Authentication Controller:
 * - Admin Login: bcrypt (cost >= 12), JWT (8h), zero auto-create, tokenVersion
 * - Student OTP login lives in studentAuthController.js
 */

import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { Admin } from '../../models/Admin.js';
import { recordAuditLog } from '../../services/auditService.js';
import { extractToken } from '../../middleware/authMiddleware.js';
import { resolveAccess } from '../../services/accessService.js';
import { checkSecondFactor } from './twoFactorController.js';
import {
  generateAdminToken,
  attachAuthCookie,
  clearAuthCookie,
  verifyToken
} from '../../utils/jwtHelper.js';

/**
 * @route   POST /api/auth/login
 * @desc    Master Admin Login authentication
 * @access  Public
 */
export const loginAdmin = async (req, res) => {
  try {
    const { email, password, code } = req.body || {};

    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Please provide both email and password'
      });
    }

    const cleanEmail = email.toLowerCase().trim();

    // 1. Query MongoDB Database for Admin account
    const admin = await Admin.findOne({ email: cleanEmail }).select('+twoFactorSecret +twoFactorBackupCodes +twoFactorLastStep');

    // Zero auto-creation: return generic 401 if not found
    if (!admin || admin.isActive === false) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    // Check if account is temporarily locked due to brute force
    if (admin.lockUntil && admin.lockUntil > Date.now()) {
      const remainingMinutes = Math.ceil((admin.lockUntil - Date.now()) / (60 * 1000));
      return res.status(423).json({
        success: false,
        message: `Account is temporarily locked due to 10 failed login attempts. Please try again after ${remainingMinutes} minute(s).`
      });
    }

    // 2. Verify password hash using bcrypt only
    if (!admin.password || (!admin.password.startsWith('$2a$') && !admin.password.startsWith('$2b$'))) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    const isMatch = await bcrypt.compare(password, admin.password);
    if (!isMatch) {
      admin.failedLoginAttempts = (admin.failedLoginAttempts || 0) + 1;
      let lockedNow = false;
      if (admin.failedLoginAttempts >= 10) {
        admin.lockUntil = new Date(Date.now() + 15 * 60 * 1000); // 15 minute lock
        lockedNow = true;
        await recordAuditLog({
          action: 'SECURITY_LOCKOUT',
          admin: { email: cleanEmail, _id: admin._id },
          targetType: 'Admin',
          targetId: admin._id,
          details: { reason: '10 consecutive failed login attempts', failedAttempts: admin.failedLoginAttempts },
          req
        });
      }
      await admin.save();

      if (lockedNow) {
        return res.status(423).json({
          success: false,
          message: 'Account locked due to 10 failed login attempts. Please try again after 15 minutes.'
        });
      }

      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    // Staff whose access was withdrawn (themselves or someone above them) cannot log in
    const access = await resolveAccess(admin);
    if (access.blocked) {
      return res.status(403).json({
        success: false,
        message: `${access.blockedReason}. Please contact your manager.`
      });
    }

    // Second step (authenticator app). The 'code needed' answer is a 200 so it is not
    // counted as a wrong password by the rate limiter; a wrong code is a 401 and counts.
    let usedBackupCode = null;
    if (admin.twoFactorEnabled) {
      if (!code) {
        return res.json({ success: false, twoFactorRequired: true, message: 'Enter the 6-digit code from your authenticator app' });
      }
      const check = checkSecondFactor(admin, code);
      if (!check.ok) {
        admin.failedLoginAttempts = (admin.failedLoginAttempts || 0) + 1;
        if (admin.failedLoginAttempts >= 10) admin.lockUntil = new Date(Date.now() + 15 * 60 * 1000);
        await admin.save();
        return res.status(401).json({ success: false, twoFactorRequired: true, message: 'Code is not correct. Use the newest code from the app, or a backup code.' });
      }
      if (check.via === 'backup') usedBackupCode = check.backupCodesLeft;
    }

    // Reset lockout counters on successful password authentication
    admin.failedLoginAttempts = 0;
    admin.lockUntil = null;
    admin.lastLoginAt = new Date();
    await admin.save();

    // 3. Issue hardened 8h Admin JWT
    const token = generateAdminToken({
      sub: admin._id,
      role: admin.role,
      tokenVersion: admin.tokenVersion ?? 0
    });

    // Attach HttpOnly cookies
    // Only the admin cookie: `cg_token` belongs to the student session on the
    // same API domain and must not be overwritten by an admin login
    attachAuthCookie(res, 'cg_admin_token', token, 8 * 60 * 60 * 1000);

    return res.json({
      success: true,
      token,
      user: {
        id: admin._id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        branchCode: admin.branchCode || ''
      },
      access,
      ...(usedBackupCode !== null ? { backupCodesLeft: usedBackupCode } : {}),
      message: 'Admin login successful'
    });
  } catch (error) {
    console.error('[authController loginAdmin Error]:', error.message);
    // Database unreachable (internet drop, Atlas down): say so, so it does not look like a wrong password
    const dbDown = /Mongo(Network|ServerSelection|NotConnected)|ENOTFOUND|ECONNRESET|ETIMEDOUT|ECONNREFUSED|timed out|connection .* closed|buffering timed out/i
      .test(`${error.name} ${error.message}`);
    return res.status(dbDown ? 503 : 500).json({
      success: false,
      message: dbDown
        ? 'Server could not reach the database (internet problem). Please check the connection and try again in a moment.'
        : 'Authentication error occurred. Please try again.'
    });
  }
};

/**
 * @route   POST /api/auth/update-credentials
 * @desc    Update Master Admin Email & Password credentials
 * @access  Admin Private (Requires Master Admin JWT)
 */
export const updateCredentials = async (req, res) => {
  try {
    const { currentPassword, newEmail, newPassword } = req.body || {};

    const adminId = req.user?.sub || req.user?.id || req.admin?._id;
    if (!adminId) {
      return res.status(401).json({
        success: false,
        message: 'Admin authorization required'
      });
    }

    const admin = await Admin.findById(adminId);
    if (!admin) {
      return res.status(404).json({
        success: false,
        message: 'Admin account record not found'
      });
    }

    // Enforce currentPassword verification
    if (!currentPassword) {
      return res.status(400).json({
        success: false,
        message: 'Current password is required to update credentials'
      });
    }

    const isMatch = await bcrypt.compare(currentPassword, admin.password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Incorrect current password'
      });
    }

    // Validate and update email
    if (newEmail) {
      const cleanEmail = newEmail.toLowerCase().trim();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(cleanEmail)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid email address format'
        });
      }

      const existing = await Admin.findOne({ email: cleanEmail, _id: { $ne: admin._id } });
      if (existing) {
        return res.status(400).json({
          success: false,
          message: 'This email is already in use by another admin account'
        });
      }
      admin.email = cleanEmail;
    }

    // Validate and update password
    if (newPassword) {
      if (typeof newPassword !== 'string' || newPassword.length < 8) {
        return res.status(400).json({
          success: false,
          message: 'New password must be at least 8 characters long'
        });
      }
      admin.password = await bcrypt.hash(newPassword, 12);
      // Their own password now: the owner's saved copy no longer applies
      admin.loginPasswordEnc = '';
      admin.passwordSetBy = 'self';
    }

    // Increment tokenVersion so all existing tokens are revoked
    admin.tokenVersion = (admin.tokenVersion || 0) + 1;
    await admin.save();

    // Issue fresh token with new tokenVersion
    const updatedToken = generateAdminToken({
      sub: admin._id,
      role: admin.role,
      tokenVersion: admin.tokenVersion
    });
    attachAuthCookie(res, 'cg_admin_token', updatedToken, 8 * 60 * 60 * 1000);

    return res.json({
      success: true,
      token: updatedToken,
      user: {
        id: admin._id,
        name: admin.name,
        email: admin.email,
        role: admin.role
      },
      message: 'Admin credentials updated successfully'
    });
  } catch (error) {
    console.error('[authController updateCredentials Error]:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Error updating admin credentials'
    });
  }
};

/**
 * @route   POST /api/auth/logout
 * @desc    Admin logout: clears the admin cookie and invalidates admin JWTs (tokenVersion)
 * @access  Public / Authenticated
 */
export const logoutUser = async (req, res) => {
  try {
    // Invalidate admin session in database by incrementing tokenVersion
    const token = req.cookies?.cg_admin_token || extractToken(req);
    if (token) {
      const decoded = verifyToken(token);
      if (decoded) {
        const adminId = decoded.sub || decoded.id;
        if (adminId && (decoded.type === 'admin' || ['Master Admin', 'Admin', 'Counselor', 'Staff'].includes(decoded.role))) {
          await Admin.findByIdAndUpdate(adminId, { $inc: { tokenVersion: 1 } });
        }
      }
    }

    clearAuthCookie(res, 'cg_admin_token');
    clearAuthCookie(res, 'token');
    return res.json({
      success: true,
      message: 'Logged out successfully'
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Error during logout'
    });
  }
};

/**
 * @route   GET /api/auth/csrf-token
 * @desc    Issues a secure cryptographic anti-CSRF token
 * @access  Public
 */
export const getCsrfToken = (req, res) => {
  const csrfToken = crypto.randomBytes(32).toString('hex');
  res.cookie('cg_csrf', csrfToken, {
    httpOnly: false,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/'
  });
  return res.json({
    success: true,
    csrfToken
  });
};
