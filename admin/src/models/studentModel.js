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

  /** ID-card photo the student added → { url, locked } or null */
  photo: async (id) => {
    const res = await apiFetch(`/admin/students/${id}/photo`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('Could not load the photo');
    return { url: URL.createObjectURL(await res.blob()), locked: res.headers.get('X-Photo-Locked') === '1' };
  },
  setPhoto: async (id, body) => parse(await apiFetch(`/admin/students/${id}/photo`, { method: 'PUT', body: JSON.stringify(body) })),

  update: async (id, changes) =>
    (await parse(await apiFetch(`/admin/students/${id}`, { method: 'PUT', body: JSON.stringify(changes) }))).data,

  remove: async (id) => parse(await apiFetch(`/admin/students/${id}`, { method: 'DELETE' }))
};
