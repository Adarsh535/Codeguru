/**
 * ============================================================================
 * ADMIN MODEL: COUNSELLING & ADMISSION (admissionModel.js)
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

const qs = (params) => {
  const p = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p.set(k, String(v)); });
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const admissionModel = {
  list: ({ status = '', q = '', branch = '', page = 1, limit = 25 } = {}) =>
    send('GET', `/admissions${qs({ status, q, branch, page, limit })}`),
  get: async (id) => (await send('GET', `/admissions/${id}`)).data,
  create: (data) => send('POST', '/admissions', data),
  update: (id, data) => send('PUT', `/admissions/${id}`, data),
  approve: (id) => send('POST', `/admissions/${id}/approve`, {}),
  reject: (id, reason) => send('POST', `/admissions/${id}/reject`, { reason }),
  cancel: (id, reason = '') => send('POST', `/admissions/${id}/cancel`, { reason }),
  /** Change an APPROVED admission's fee plan (discount/scholarship/installments) */
  adjustFee: (id, feePlan) => send('POST', `/admissions/${id}/adjust-fee`, feePlan),

  /** Branch-scoped student search for the counselling form (top 20) */
  searchStudents: async (q = '', branch = '') => (await send('GET', `/admissions/meta/students${qs({ q, branch })}`)).data || [],
  /** Add a walk-in student ({ name, phone, email, branchCode }) or one from a lead ({ leadRef }). Same mobile = same student. */
  addStudent: (data) => send('POST', '/admissions/meta/students', data),
  /** Course titles for the datalist (public catalogue) */
  courseTitles: async () => {
    const data = await send('GET', '/courses');
    return [...new Set((data.data || []).map((c) => c.title).filter(Boolean))];
  }
};
