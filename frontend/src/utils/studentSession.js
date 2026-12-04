/**
 * ============================================================================
 * STUDENT SESSION HELPERS (utils/studentSession.js)
 * ============================================================================
 * The real session is the httpOnly `cg_token` cookie. `codeguru_user` in
 * localStorage is only a display cache (name, student ID) so the navbar can
 * render instantly; it is re-checked against the backend on every page load
 * and cleared when the server says the session is gone.
 */

import { userModel } from '../models/userModel';

const KEY = 'codeguru_user';

const notify = () => {
  window.dispatchEvent(new Event('storage'));
  window.dispatchEvent(new CustomEvent('codeguru_user_updated'));
};

export function getCachedStudent() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    // Old fake logins (before OTP) have no studentId: treat as logged out
    return parsed && parsed.studentId ? parsed : null;
  } catch {
    return null;
  }
}

export function saveStudent(student) {
  if (typeof window === 'undefined' || !student) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...student, isLoggedIn: true }));
    localStorage.setItem('codeguru_lead_submitted', student.phone || '');
  } catch {}
  notify();
}

export function clearStudent() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem('codeguru_token');
    localStorage.removeItem('token');
  } catch {}
  notify();
}

/** Ask the backend who is logged in; keeps the cache in sync. */
export async function refreshStudent() {
  const res = await userModel.me();
  if (res.success && res.student) {
    saveStudent(res.student);
    return res.student;
  }
  if (res.status === 401 || res.status === 403) clearStudent();
  return getCachedStudent();
}

export async function logoutStudent() {
  await userModel.logout();
  clearStudent();
}
