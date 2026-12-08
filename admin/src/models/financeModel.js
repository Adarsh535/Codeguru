/**
 * ============================================================================
 * ADMIN MODEL: FEES & FINANCE (financeModel.js)
 * ============================================================================
 * Talks to /api/finance. Money is whole rupees; GST parts have 2 decimals.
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

const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '' && v !== false) p.set(k, String(v === true ? 1 : v));
  });
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const PAYMENT_MODES = [
  { key: 'cash', label: 'Cash' },
  { key: 'upi', label: 'UPI' },
  { key: 'bank', label: 'Bank transfer' },
  { key: 'card', label: 'Card' },
  { key: 'cheque', label: 'Cheque' }
];
export const modeLabel = (m) => PAYMENT_MODES.find((x) => x.key === m)?.label || m || '—';

export const EXPENSE_CATEGORIES = ['Rent', 'Salary', 'Electricity', 'Internet', 'Marketing', 'Maintenance', 'Stationery', 'Other'];

/** ₹1,23,456 (Indian grouping; up to 2 decimals when present) */
export const rupees = (n, { decimals } = {}) => {
  const v = Number(n || 0);
  const opts = decimals ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 2 };
  return `₹${v.toLocaleString('en-IN', opts)}`;
};

/** Today in India as YYYY-MM-DD */
export const istToday = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
export const monthStart = (key = istToday()) => `${key.slice(0, 7)}-01`;
export const monthEnd = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${ym}-${String(last).padStart(2, '0')}`;
};

export const financeModel = {
  summary: (params) => send('GET', `/finance/summary${qs(params)}`).then((r) => r.data),
  dues: (params) => send('GET', `/finance/dues${qs(params)}`),
  student: (studentRef) => send('GET', `/finance/student/${studentRef}`),

  /** Downloads the dues list as a CSV file straight from the server */
  exportDues: async (params) => {
    const res = await apiFetch(`/finance/dues/export${qs(params)}`);
    if (!res.ok) throw new Error(`Export failed (${res.status})`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fee-dues-${istToday()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  payments: (params) => send('GET', `/finance/payments${qs(params)}`),
  collect: (data) => send('POST', '/finance/payments', data),
  cancel: (id, reason, refund) => send('POST', `/finance/payments/${id}/cancel`, { reason, ...(refund || {}) }),
  receipt: (id) => send('GET', `/finance/payments/${id}/receipt`).then((r) => r.data),
  gstReport: (params) => send('GET', `/finance/gst-report${qs(params)}`).then((r) => r.data || []),

  /** All pages of a payment list (for CSV export) */
  allPayments: async (params) => {
    const out = [];
    for (let page = 1; page <= 50; page += 1) {
      const r = await send('GET', `/finance/payments${qs({ ...params, page, limit: 200 })}`);
      out.push(...(r.data || []));
      if (out.length >= (r.total || 0) || !(r.data || []).length) break;
    }
    return out;
  },

  expenses: (params) => send('GET', `/finance/expenses${qs(params)}`),
  addExpense: (data) => send('POST', '/finance/expenses', data),
  deleteExpense: (id) => send('DELETE', `/finance/expenses/${id}`)
};
