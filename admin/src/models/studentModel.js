/**
 * ============================================================================
 * ADMIN MODEL: STUDENTS (studentModel.js)
 * ============================================================================
 * Students who registered on the website with WhatsApp OTP (Code Guru IDs).
 */

import { apiFetch } from './apiClient';

const parse = async (res) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(data.message || `Request failed (${res.status})`);
  }
  return data;
};

export const studentModel = {
  list: async ({ search = '', status = '', page = 1, limit = 25 } = {}) => {
    const q = new URLSearchParams();
    if (search) q.set('search', search);
    if (status) q.set('status', status);
    q.set('page', String(page));
    q.set('limit', String(limit));
    return parse(await apiFetch(`/admin/students?${q.toString()}`));
  },

  get: async (id) => (await parse(await apiFetch(`/admin/students/${id}`))).data,

  update: async (id, changes) =>
    (await parse(await apiFetch(`/admin/students/${id}`, { method: 'PUT', body: JSON.stringify(changes) }))).data
};
