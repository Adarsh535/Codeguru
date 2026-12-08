/**
 * ADMIN MODEL: DASHBOARD SUMMARY (dashboardModel.js)   → /api/admin/dashboard/summary
 * Real numbers from payments, admissions, students, attendance and leads.
 */
import { apiFetch } from './apiClient';

export const dashboardModel = {
  summary: async () => {
    const res = await apiFetch('/admin/dashboard/summary');
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) throw new Error(data.message || `Request failed (${res.status})`);
    return data.data;
  }
};
