/**
 * ============================================================================
 * MODEL LAYER: STUDENT AUTH (userModel.js)
 * ============================================================================
 * Mobile number + WhatsApp OTP login. The session lives in an httpOnly cookie
 * set by the backend; nothing secret is kept in the browser.
 */

import { apiFetch } from './apiClient';

const send = async (method, path, body) => {
  try {
    const res = await apiFetch(path, {
      method,
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, ...data };
  } catch (err) {
    return { status: 0, success: false, message: 'Unable to connect. Please check your internet and try again.' };
  }
};

export const userModel = {
  /** POST /auth/student/send-otp → { success, isRegistered, expiresInSec, resendAfterSec } */
  sendOtp: (phone) => send('POST', '/auth/student/send-otp', { phone }),

  /** POST /auth/student/verify-otp → { success, isNew, student } | { needsName } */
  verifyOtp: ({ phone, code, name, email }) =>
    send('POST', '/auth/student/verify-otp', { phone, code, name, email }),

  /** GET /auth/student/me → { success, student } (401 when not logged in) */
  me: () => send('GET', '/auth/student/me'),

  /** PUT /auth/student/profile */
  updateProfile: (payload) => send('PUT', '/auth/student/profile', payload),

  /** POST /auth/student/logout (clears only the student session cookie) */
  logout: () => send('POST', '/auth/student/logout')
};
