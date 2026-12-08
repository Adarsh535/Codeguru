/**
 * ADMIN MODEL: TESTS, MARKS & PROGRESS NOTES (teachingModel.js)   → /api/teaching
 */
import { apiFetch } from './apiClient';

const parse = async (res) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.message || `Request failed (${res.status})`);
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

export const teachingModel = {
  assessments: ({ batchId = '', page = 1, limit = 50 } = {}) => send('GET', `/teaching/assessments${qs({ batchId, page, limit })}`),
  assessment: async (id) => (await send('GET', `/teaching/assessments/${id}`)).data,
  createAssessment: (data) => send('POST', '/teaching/assessments', data),
  saveAssessment: (id, data) => send('PUT', `/teaching/assessments/${id}`, data),
  removeAssessment: (id) => send('DELETE', `/teaching/assessments/${id}`),

  notes: ({ batchId = '', studentRef = '', kind = '', status = '', page = 1, limit = 50 } = {}) =>
    send('GET', `/teaching/notes${qs({ batchId, studentRef, kind, status, page, limit })}`),
  addNote: (data) => send('POST', '/teaching/notes', data),
  reviewNote: (id, data) => send('PUT', `/teaching/notes/${id}/review`, data),
  removeNote: (id) => send('DELETE', `/teaching/notes/${id}`)
};
