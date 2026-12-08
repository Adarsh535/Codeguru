/**
 * ============================================================================
 * ADMIN MODEL: CERTIFICATES (certificateModel.js)
 * ============================================================================
 */

import { apiFetch } from './apiClient';

const parse = async (res) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    const err = new Error(data.message || `Request failed (${res.status})`);
    err.reasons = data.reasons || [];
    throw err;
  }
  return data;
};
const send = async (method, path, body) =>
  parse(await apiFetch(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) }));
const qs = (params) => new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();

export const VERIFY_BASE = 'https://codegurru.in/verify';

export const certificateModel = {
  ready: (q = '') => send('GET', `/certificates/admissions-ready?${qs({ q })}`),
  eligibility: (admissionId) => send('GET', `/certificates/eligibility?${qs({ admissionId })}`),
  list: ({ q = '', status = '', branch = '', page = 1 } = {}) =>
    send('GET', `/certificates?${qs({ q, status, branch, page, limit: 50 })}`),
  get: async (id) => (await send('GET', `/certificates/${id}`)).data,
  issue: (data) => send('POST', '/certificates', data),
  revoke: (id, reason) => send('POST', `/certificates/${id}/revoke`, { reason }),
  requests: (status = 'pending') => send('GET', `/certificates/requests?${qs({ status })}`),
  approveRequest: (id, data = {}) => send('POST', `/certificates/requests/${id}/approve`, data),
  rejectRequest: (id, reason) => send('POST', `/certificates/requests/${id}/reject`, { reason })
};
