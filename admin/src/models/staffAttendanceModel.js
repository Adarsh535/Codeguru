/**
 * ADMIN MODEL: STAFF ATTENDANCE (staffAttendanceModel.js)
 */
import { apiFetch } from './apiClient';

const parse = async (res) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    const err = new Error(data.message || `Request failed (${res.status})`);
    err.data = data;
    throw err;
  }
  return data;
};
const send = async (method, path, body) =>
  parse(await apiFetch(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) }));

export const staffAttendanceModel = {
  me: (month = '') => send('GET', `/staff-attendance/me${month ? `?month=${month}` : ''}`),
  checkIn: () => send('POST', '/staff-attendance/check-in', {}),
  checkOut: (reason = '') => send('POST', '/staff-attendance/check-out', { reason }),
  day: (date = '') => send('GET', `/staff-attendance/day${date ? `?date=${date}` : ''}`),
  month: (month = '') => send('GET', `/staff-attendance/month${month ? `?month=${month}` : ''}`),
  correct: (adminId, day, data) => send('PUT', `/staff-attendance/${adminId}/${day}`, data),
  config: () => send('GET', '/staff-attendance/config'),
  saveConfig: (data) => send('PUT', '/staff-attendance/config', data)
};
