/**
 * ============================================================================
 * ADMIN MODEL: CALLING (callingModel.js)  -  Phase 3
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

export const callingModel = {
  queue: ({ view = '', q = '', callStatus = '', caller = '', branch = '', page = 1, limit = 50 } = {}) =>
    send('GET', `/leads/calling/queue${qs({ view, q, callStatus, caller, branch, page, limit })}`),
  callers: async (branch = '') => (await send('GET', `/leads/calling/callers${qs({ branch })}`)).data || [],
  report: ({ date = '', branch = '' } = {}) => send('GET', `/leads/calling/report${qs({ date, branch })}`),
  autoAssign: (branch = '') => send('POST', '/leads/calling/auto-assign', { branch }),
  assign: (leadId, adminId) => send('PUT', `/leads/${leadId}/assign`, { adminId: adminId || null }),
  logCall: (leadId, data) => send('POST', `/leads/${leadId}/call`, data),
  talkReport: ({ from = '', to = '', by = '', q = '', branch = '' } = {}) =>
    send('GET', `/leads/reports/talks${qs({ from, to, by, q, branch })}`),
  history: async (leadId) => (await send('GET', `/leads/${leadId}/calls`)).data || []
};
