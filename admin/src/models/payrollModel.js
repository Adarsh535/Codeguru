/**
 * ADMIN MODEL: STAFF SALARY (payrollModel.js)   → /api/payroll
 */
import { apiFetch } from './apiClient';

const parse = async (res) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.message || `Request failed (${res.status})`);
  return data;
};
const send = async (method, path, body) =>
  parse(await apiFetch(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) }));

export const payrollModel = {
  me: () => send('GET', '/payroll/me'),
  ask: (slipId, text) => send('POST', `/payroll/me/slips/${slipId}/query`, { text }),

  config: async () => (await send('GET', '/payroll/config')).data,
  saveConfig: (data) => send('PUT', '/payroll/config', data),
  staff: () => send('GET', '/payroll/staff'),
  saveProfile: (adminId, data) => send('PUT', `/payroll/staff/${adminId}`, data),

  month: (month) => send('GET', `/payroll/month${month ? `?month=${month}` : ''}`),
  generate: (month, adminIds) => send('POST', '/payroll/month/generate', { month, ...(adminIds ? { adminIds } : {}) }),

  slip: async (id) => (await send('GET', `/payroll/slips/${id}`)).data,
  updateSlip: (id, data) => send('PUT', `/payroll/slips/${id}`, data),
  approve: (id) => send('POST', `/payroll/slips/${id}/approve`),
  reopen: (id) => send('POST', `/payroll/slips/${id}/reopen`),
  removeSlip: (id) => send('DELETE', `/payroll/slips/${id}`),
  pay: (id, data) => send('POST', `/payroll/slips/${id}/pay`, data),
  removePayment: (id, paymentId) => send('DELETE', `/payroll/slips/${id}/payments/${paymentId}`),
  reply: (id, reply) => send('POST', `/payroll/slips/${id}/reply`, { reply }),

  advances: (adminId = '') => send('GET', `/payroll/advances${adminId ? `?adminId=${adminId}` : ''}`),
  giveAdvance: (data) => send('POST', '/payroll/advances', data),
  advance: async (id) => (await send('GET', `/payroll/advances/${id}`)).data,
  removeAdvance: (id) => send('DELETE', `/payroll/advances/${id}`)
};

export const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
export const PAY_MODE_LABELS = { cash: 'Cash', bank: 'Bank transfer', upi: 'UPI', cheque: 'Cheque' };
export const SLIP_STATUS = {
  draft: { label: 'Draft', cls: 'bg-slate-100 text-slate-600' },
  approved: { label: 'Approved · not paid', cls: 'bg-blue-50 text-blue-700' },
  partial: { label: 'Partly paid', cls: 'bg-amber-50 text-amber-700' },
  paid: { label: 'Paid', cls: 'bg-emerald-50 text-emerald-700' }
};
