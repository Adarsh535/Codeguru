/**
 * ============================================================================
 * ADMIN MODEL: HR & PLACEMENT RECORDS (placementModel.js)
 * ============================================================================
 * /api/placement-records — jobs, internships, industry visits (module: placements).
 */

import { apiFetch } from './apiClient';

const parse = async (res) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.message || `Request failed (${res.status})`);
  return data;
};
const send = async (method, path, body) =>
  parse(await apiFetch(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) }));

const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p.set(k, String(v)); });
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const placementModel = {
  list: (params) => send('GET', `/placement-records${qs({ limit: 100, ...params })}`),
  summary: async () => (await send('GET', '/placement-records/summary')).data || {},
  get: async (id) => (await send('GET', `/placement-records/${id}`)).data,
  create: (data) => send('POST', '/placement-records', data),
  update: (id, data) => send('PUT', `/placement-records/${id}`, data),
  remove: (id) => send('DELETE', `/placement-records/${id}`),
  students: async (q = '') => (await send('GET', `/placement-records/meta/students${qs({ q })}`)).data || [],
  batches: async () => (await send('GET', '/placement-records/meta/batches')).data || []
};
