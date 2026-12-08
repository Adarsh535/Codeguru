/**
 * ============================================================================
 * ADMIN MODEL: ID CARDS (idCardModel.js)
 * Staff apply for their own ID card → owner approves/rejects/revokes.
 * Owner can also preview/print approved student ID cards.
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

const photoUrl = async (path) => {
  const res = await apiFetch(path);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('Could not load the photo');
  return URL.createObjectURL(await res.blob());
};

export const idCardModel = {
  // ---- staff: my own card ----
  mine: () => send('GET', '/admin/id-card/me'),
  myPhoto: () => photoUrl('/admin/id-card/me/photo'),
  apply: (data) => send('POST', '/admin/id-card/me', data),

  // ---- owner: requests / all staff cards ----
  list: ({ status = '', q = '' } = {}) => send('GET', `/admin/id-cards${qs({ status, q })}`),
  get: async (id) => (await send('GET', `/admin/id-cards/${id}`)),
  photo: (id) => photoUrl(`/admin/id-cards/${id}/photo`),
  approve: (id, data) => send('POST', `/admin/id-cards/${id}/approve`, data),
  reject: (id, reason) => send('POST', `/admin/id-cards/${id}/reject`, { reason }),
  revoke: (id, reason) => send('POST', `/admin/id-cards/${id}/revoke`, { reason }),

  // ---- owner: student cards ----
  students: (q = '') => send('GET', `/admin/id-cards/students${qs({ q })}`),
  studentCard: async (id) => (await send('GET', `/admin/id-cards/students/${id}`)),
  studentPhoto: (id) => photoUrl(`/admin/students/${id}/photo`)
};
