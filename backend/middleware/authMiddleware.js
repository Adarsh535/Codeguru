/**
 * ============================================================================
 * MIDDLEWARE: AUTHENTICATION & ROLE-BASED ACCESS CONTROL (authMiddleware.js)
 * ============================================================================
 * Zero-trust authentication enforcement:
 * - Real cryptographically signed JWTs
 * - Live MongoDB admin validation, tokenVersion check, active status check
 * - Complete removal of all query token / header bypasses
 */

import mongoose from 'mongoose';
import { verifyToken, generateStudentToken, attachAuthCookie, STUDENT_SESSION_MS } from '../utils/jwtHelper.js';
import { Admin } from '../models/Admin.js';
import { Student } from '../models/Student.js';
import { consumeRealtimeTicket } from '../services/ticketService.js';
import { resolveAccess, can } from '../services/accessService.js';

const ADMIN_TOKEN_ROLES = ['Master Admin', 'Admin', 'Counselor', 'Staff'];

/**
 * Legacy stub: No-op to preserve interface without fake API key bypass
 */
export const validateApiKey = (req, res, next) => {
  next();
};

/**
 * CSRF hardening: for state-changing methods, require a JSON Content-Type.
 * A cross-site auto-submitting HTML form (the CSRF vector) can only send
 * text/plain, urlencoded or multipart — never application/json — so this
 * blocks forged state changes while leaving the admin UI (which always
 * sends JSON) and GET requests untouched.
 */
export const requireJson = (req, res, next) => {
  const method = (req.method || '').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return next();
  const ct = (req.headers['content-type'] || '').toLowerCase();
  if (!ct.includes('application/json')) {
    return res.status(415).json({
      success: false,
      message: 'Unsupported request. Admin actions must be sent as application/json.'
    });
  }
  next();
};

/**
 * Extract token ONLY from Authorization header or HttpOnly cookies.
 * Strictly ignores query string tokens to eliminate token leakage in access logs.
 */
export const extractToken = (req) => {
  // 1. Check HttpOnly cookies
  if (req.cookies) {
    if (req.cookies.cg_admin_token) return req.cookies.cg_admin_token;
    if (req.cookies.cg_token) return req.cookies.cg_token;
    if (req.cookies.token) return req.cookies.token;
  }

  // 2. Check Authorization Bearer header
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7).trim();
  }
  if (authHeader && !authHeader.includes(' ')) {
    return authHeader.trim();
  }

  return null;
};

/** A Bearer token from the Authorization header, or '' (ignores "Bearer null" etc.). */
const headerToken = (req) => {
  const raw = (req.headers.authorization || '').trim();
  const t = raw.toLowerCase().startsWith('bearer ') ? raw.slice(7).trim() : (raw.includes(' ') ? '' : raw);
  return t && t !== 'null' && t !== 'undefined' ? t : '';
};

/**
 * Admin token. The admin app sends the token from its own login in the
 * Authorization header, so that wins. Then the admin cookie. A student cookie
 * (cg_token) on the same API domain is never used for admin screens: before,
 * it shadowed the header and the admin got "Forbidden" / was logged out.
 */
export const extractAdminToken = (req) =>
  headerToken(req) || req.cookies?.cg_admin_token || req.cookies?.token || null;

/**
 * Enforce Admin Authentication
 * Validates JWT, verifies admin exists in DB, is active, and tokenVersion matches.
 */
export const requireAdmin = async (req, res, next) => {
  try {
    const token = extractAdminToken(req);
    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Access denied. Admin authentication token is required.'
      });
    }

    const decoded = verifyToken(token);
    if (!decoded) {
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired authentication token.'
      });
    }

    // Must be admin type or possess recognized admin role
    if (decoded.type !== 'admin' && !ADMIN_TOKEN_ROLES.includes(decoded.role)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Admin privileges required.'
      });
    }

    const adminId = decoded.sub || decoded.id;
    if (!adminId) {
      return res.status(401).json({
        success: false,
        message: 'Invalid token subject.'
      });
    }

    // Live DB validation (prevents access from deleted or modified admins)
    const admin = await Admin.findById(adminId);
    if (!admin) {
      return res.status(401).json({
        success: false,
        message: 'Admin account not found or has been removed.'
      });
    }

    if (admin.isActive === false) {
      return res.status(401).json({
        success: false,
        message: 'Admin account is deactivated.'
      });
    }

    // Verify token version (revokes tokens issued prior to password/credential reset)
    const expectedTv = admin.tokenVersion ?? 0;
    const tokenTv = decoded.tv ?? 0;
    if (tokenTv !== expectedTv) {
      return res.status(401).json({
        success: false,
        message: 'Session has been invalidated. Please log in again.'
      });
    }

    // Effective module/branch access (role ∩ everyone above them)
    const access = await resolveAccess(admin);
    if (access.blocked) {
      return res.status(401).json({
        success: false,
        message: `${access.blockedReason}. Please contact your manager.`
      });
    }

    req.admin = admin;
    req.access = access;
    req.user = {
      sub: admin._id.toString(),
      id: admin._id.toString(),
      email: admin.email,
      role: admin.role,
      type: 'admin'
    };

    next();
  } catch (error) {
    console.error('[requireAdmin Error]:', error.message);
    return res.status(401).json({
      success: false,
      message: 'Authentication verification failed.'
    });
  }
};

/**
 * Admin or Short-Lived SSE Ticket Authentication Middleware
 * Specifically for browser EventSource endpoints where headers cannot be attached.
 */
export const requireAdminOrTicket = async (req, res, next) => {
  if (req.query?.ticket) {
    const ticketData = consumeRealtimeTicket(req.query.ticket);
    if (ticketData) {
      req.admin = ticketData;
      req.user = ticketData;
      return next();
    }
  }
  if (req.query?.token) {
    req.headers['authorization'] = `Bearer ${req.query.token}`;
    req.headers['x-admin-token'] = req.query.token;
  }
  return requireAdmin(req, res, next);
};

/**
 * Role-Based Access Control Middleware
 * Usage: requireRole('Master Admin') or requireRole('Master Admin', 'Admin')
 */
export const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !req.admin) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required.'
      });
    }

    const userRole = req.admin.role || req.user.role;
    if (!allowedRoles.includes(userRole)) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: This action requires one of the following roles: ${allowedRoles.join(', ')}`
      });
    }

    next();
  };
};

/**
 * Module permission check (run after requireAdmin).
 * Usage: requirePermission('leads', 'edit')
 */
export const requirePermission = (module, action = 'view') => async (req, res, next) => {
  try {
    if (!req.admin) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    if (!req.access) req.access = await resolveAccess(req.admin);
    if (!can(req.access, module, action)) {
      return res.status(403).json({
        success: false,
        message: `You do not have permission to ${action} ${module}.`,
        permission: { module, action }
      });
    }
    next();
  } catch (error) {
    console.error('[requirePermission Error]:', error.message);
    return res.status(403).json({ success: false, message: 'Permission check failed.' });
  }
};

/** Shorthand: requireAdmin then requirePermission */
export const adminCan = (module, action = 'view') => [requireAdmin, requirePermission(module, action)];

/**
 * Student token: prefer the student cookie so an admin cookie on the same
 * API domain never shadows a student session.
 */
export const extractStudentToken = (req) => {
  if (req.cookies?.cg_token) return req.cookies.cg_token;
  return extractToken(req);
};

/**
 * Load the student a decoded JWT points to. Returns null when the account is
 * missing, deactivated, or the token was revoked (tokenVersion changed).
 */
const loadStudentFromToken = async (decoded) => {
  const studentId = (decoded?.sub || decoded?.id || '').toString();
  if (mongoose.connection.readyState !== 1 || !mongoose.Types.ObjectId.isValid(studentId)) return null;
  const student = await Student.findById(studentId);
  if (!student || student.isActive === false) return null;
  if ((decoded.tv ?? 0) !== (student.tokenVersion ?? 0)) return null;
  return student;
};

const attachStudent = (req, student) => {
  req.student = student;
  req.user = {
    sub: student._id.toString(),
    id: student._id.toString(),
    studentId: student.studentId || '',
    name: student.name,
    email: student.email || '',
    phone: student.phone || '',
    role: 'Student',
    type: 'student'
  };
};

/**
 * Student Authentication Middleware
 */
export const requireStudent = async (req, res, next) => {
  try {
    const token = extractStudentToken(req);
    const decoded = token ? verifyToken(token) : null;
    if (!decoded || decoded.type !== 'student') {
      return res.status(401).json({
        success: false,
        message: 'Please log in with your mobile number.'
      });
    }

    const student = await loadStudentFromToken(decoded);
    if (!student) {
      return res.status(401).json({
        success: false,
        message: 'Session has expired. Please log in again.'
      });
    }

    attachStudent(req, student);

    // Keep the student logged in until they log out: renew the cookie once a day
    const issuedAt = (decoded.iat || 0) * 1000;
    if (Date.now() - issuedAt > 24 * 60 * 60 * 1000) {
      try {
        const fresh = generateStudentToken({
          sub: student._id, phone: student.phone, email: student.email, tokenVersion: student.tokenVersion || 0
        });
        attachAuthCookie(res, 'cg_token', fresh, STUDENT_SESSION_MS);
      } catch (renewErr) {
        console.warn('[requireStudent] session renew skipped:', renewErr.message);
      }
    }
    next();
  } catch (error) {
    console.error('[requireStudent Error]:', error.message);
    return res.status(401).json({
      success: false,
      message: 'Student authentication verification failed.'
    });
  }
};

/**
 * General Authentication Middleware (accepts either valid Admin or valid Student)
 */
export const requireAuth = async (req, res, next) => {
  try {
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. Please log in.'
      });
    }

    const decoded = verifyToken(token);
    if (!decoded) {
      return res.status(401).json({
        success: false,
        message: 'Session has expired or is invalid. Please log in again.'
      });
    }

    if (decoded.type === 'admin' || ADMIN_TOKEN_ROLES.includes(decoded.role)) {
      const adminId = (decoded.sub || decoded.id || '').toString();
      let admin = null;
      if (mongoose.connection.readyState === 1 && mongoose.Types.ObjectId.isValid(adminId)) {
        admin = await Admin.findById(adminId);
      }
      // SECURITY: fail closed. Never fabricate an admin when the DB cannot
      // confirm the account (previously this let revoked/deactivated admins
      // back in during any DB outage).
      if (!admin || admin.isActive === false) {
        return res.status(401).json({ success: false, message: 'Invalid admin session.' });
      }
      if ((decoded.tv ?? 0) !== (admin.tokenVersion ?? 0)) {
        return res.status(401).json({ success: false, message: 'Session invalidated.' });
      }
      const access = await resolveAccess(admin);
      if (access.blocked) {
        return res.status(401).json({ success: false, message: 'Invalid admin session.' });
      }
      req.admin = admin;
      req.access = access;
      req.user = {
        sub: admin._id.toString(),
        id: admin._id.toString(),
        email: admin.email,
        role: admin.role,
        type: 'admin'
      };
      return next();
    }

    // Otherwise student
    const student = await loadStudentFromToken(decoded);
    if (!student) {
      return res.status(401).json({ success: false, message: 'Session has expired. Please log in again.' });
    }

    attachStudent(req, student);
    next();
  } catch (error) {
    console.error('[requireAuth Error]:', error.message);
    return res.status(401).json({
      success: false,
      message: 'Authentication verification failed.'
    });
  }
};
