/**
 * ============================================================================
 * RATE LIMITER MIDDLEWARES (backend/middleware/rateLimiter.js)
 * ============================================================================
 * There is NO general request limit: the website and the admin panel can make
 * as many normal requests as they need.
 *
 * Only three abuse guards remain, and only in production (local testing is
 * never limited):
 *  - Admin/staff login: counts WRONG passwords only
 *  - Student OTP: sending / verifying codes (each WhatsApp OTP costs money)
 *  - Public enquiry form: spam protection
 */

import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

const notProduction = () => process.env.NODE_ENV !== 'production';

/**
 * Admin/staff login limiters. Only FAILED attempts count, so a branch where
 * many staff share one Wi-Fi can still log in normally.
 *  - per account (IP + email): 5 wrong passwords per 15 minutes
 *  - per network (IP): 30 wrong passwords per 15 minutes
 * (each account is also locked for 15 min after 10 wrong passwords in a row)
 */
const loginEmailKey = (req) => String(req.body?.email || '').toLowerCase().trim().slice(0, 120);

export const adminLoginLimiter = rateLimit({
  skip: notProduction,
  windowMs: 15 * 60 * 1000,
  max: 5,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip || '')}|${loginEmailKey(req)}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many wrong passwords for this account. Please try again after 15 minutes.'
  }
});

export const adminLoginNetworkLimiter = rateLimit({
  skip: notProduction,
  windowMs: 15 * 60 * 1000,
  max: 30,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many login attempts from this network. Please try again after 15 minutes.'
  }
});

export const authLimiter = [adminLoginNetworkLimiter, adminLoginLimiter];

/**
 * Student OTP Send Limiter: 10 OTP requests per hour per IP
 * (each number also has its own 60s cooldown and 5-per-day cap in the controller)
 */
export const otpLimiter = rateLimit({
  skip: notProduction,
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many OTP requests from this network. Please try again later.'
  }
});

/**
 * Student OTP Verify Limiter: 30 verify attempts per 15 minutes per IP
 * (each code also burns itself after 5 wrong tries)
 */
export const otpVerifyLimiter = rateLimit({
  skip: notProduction,
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many attempts from this network. Please try again later.'
  }
});

/**
 * Global API limiter: a flood guard, not a tight limit. 1000 requests per minute per IP,
 * high enough for a whole branch of students on one Wi-Fi. Live streams are not counted.
 */
export const globalApiLimiter = rateLimit({
  skip: (req) => notProduction() || req.path.endsWith('/stream') || req.path === '/health',
  windowMs: 60 * 1000,
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many requests from this network. Please wait a minute and try again.'
  }
});

/**
 * Public Lead Form Limiter: 60 submissions per hour per IP
 */
export const leadLimiter = rateLimit({
  skip: notProduction,
  windowMs: 60 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many inquiries submitted from this network. Please wait an hour before submitting again.'
  }
});
