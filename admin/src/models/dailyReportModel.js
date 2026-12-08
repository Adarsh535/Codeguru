/**
 * ADMIN MODEL: DAILY WORK REPORTS (dailyReportModel.js)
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

export const dailyReportModel = {
  submit: (data) => send('POST', '/daily-reports', data),
  mine: () => send('GET', '/daily-reports/mine'),
  list: ({ from = '', to = '', by = '', role = '', q = '' } = {}) => send('GET', `/daily-reports${qs({ from, to, by, role, q })}`),
  seen: (id) => send('PUT', `/daily-reports/${id}/seen`, {})
};
