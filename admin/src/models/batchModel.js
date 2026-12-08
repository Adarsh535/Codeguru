/**
 * ============================================================================
 * ADMIN MODEL: BATCHES & DAILY TOPICS (batchModel.js)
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

export const batchModel = {
  list: ({ status = '', q = '', branch = '', page = 1, limit = 50 } = {}) =>
    send('GET', `/batches${qs({ status, q, branch, page, limit })}`),
  get: async (id) => (await send('GET', `/batches/${id}`)).data,
  create: (data) => send('POST', '/batches', data),
  update: (id, data) => send('PUT', `/batches/${id}`, data),
  remove: (id) => send('DELETE', `/batches/${id}`),
  changeStudents: (id, { add = [], remove = [] }) => send('POST', `/batches/${id}/students`, { add, remove }),

  topics: async (id) => (await send('GET', `/batches/${id}/topics?limit=100`)).data || [],
  addTopic: (id, data) => send('POST', `/batches/${id}/topics`, data),
  deleteTopic: (topicId) => send('DELETE', `/batches/topics/${topicId}`),

  teachers: async (branch = '') => (await send('GET', `/batches/meta/teachers${qs({ branch })}`)).data || [],
  branches: async () => (await send('GET', '/branches')).data || []
};
