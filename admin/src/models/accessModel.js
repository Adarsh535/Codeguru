/**
 * ============================================================================
 * ADMIN MODEL: BRANCHES, STAFF, ROLES, AUDIT (accessModel.js)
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

export const accessModel = {
  me: () => send('GET', '/admin/me'),

  branches: async () => (await send('GET', '/admin/branches')).data || [],
  createBranch: (data) => send('POST', '/admin/branches', data),
  updateBranch: (id, data) => send('PUT', `/admin/branches/${id}`, data),

  roles: () => send('GET', '/admin/roles'),
  createRole: (data) => send('POST', '/admin/roles', data),
  updateRole: (id, data) => send('PUT', `/admin/roles/${id}`, data),
  deleteRole: (id) => send('DELETE', `/admin/roles/${id}`),

  staff: async () => (await send('GET', '/admin/staff')).data || [],
  createStaff: (data) => send('POST', '/admin/staff', data),
  updateStaff: (id, data) => send('PUT', `/admin/staff/${id}`, data),
  deleteStaff: (id) => send('DELETE', `/admin/staff/${id}`),
  staffLogin: async (id) => (await send('GET', `/admin/staff/${id}/password`)).data,

  auditLogs: ({ action = '', q = '', page = 1 } = {}) => {
    const p = new URLSearchParams({ page: String(page), limit: '50' });
    if (action) p.set('action', action);
    if (q) p.set('q', q);
    return send('GET', `/admin/audit-logs?${p.toString()}`);
  }
};
