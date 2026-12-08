/**
 * ============================================================================
 * ADMIN MODEL: ATTENDANCE (attendanceModel.js)
 * ============================================================================
 */

import { apiFetch } from './apiClient';

const parse = async (res) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(data.message || `Request failed (${res.status})`);
  }
  return data;
};
const send = async (method, path, body) =>
  parse(await apiFetch(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) }));
const qs = (params) => new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();

/** Today in India as YYYY-MM-DD */
export const istToday = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
export const shiftDate = (key, days) => {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export const attendanceModel = {
  batches: async () => (await send('GET', '/attendance/batches')).data || [],
  sheet: (batchId, date) => send('GET', `/attendance/sheet?${qs({ batchId, date })}`),
  saveSheet: (batchId, date, entries) => send('PUT', '/attendance/sheet', { batchId, date, entries }),
  report: (batchId, from, to) => send('GET', `/attendance/report?${qs({ batchId, from, to })}`),
  auditQueue: async (status = 'pending') => (await send('GET', `/attendance/audit?${qs({ status })}`)).data || [],
  audit: (id, auditStatus, auditNote = '') => send('POST', `/attendance/${id}/audit`, { auditStatus, auditNote }),
  leaves: (status = 'pending') => send('GET', `/attendance/leaves?${qs({ status })}`),
  decideLeave: (id, decision, note = '') => send('POST', `/attendance/leaves/${id}/decide`, { decision, note }),
  /** Student punch-in selfie (private) → object URL; caller revokes it */
  selfie: async (id) => {
    const res = await apiFetch(`/attendance/${id}/selfie`);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.message || 'Selfie not available');
    }
    return URL.createObjectURL(await res.blob());
  }
};
