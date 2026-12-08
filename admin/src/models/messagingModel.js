/**
 * ADMIN MODEL: WHATSAPP MESSAGES (messagingModel.js) → /api/admin/messages/*
 */
import { apiFetch } from './apiClient';

const call = async (method, path, body) => {
  const res = await apiFetch(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.message || `Request failed (${res.status})`);
  return data;
};

export const messagingModel = {
  status: async () => (await call('GET', '/admin/messages/status')).data,
  welcome: (admissionId) => call('POST', `/admin/messages/welcome/${admissionId}`),
  feeReminders: () => call('GET', '/admin/messages/fee-reminders'),
  sendFeeReminders: (admissionIds, force = false) => call('POST', '/admin/messages/fee-reminders', { admissionIds, force }),
  log: async ({ kind = '', limit = 100 } = {}) => (await call('GET', `/admin/messages/log?limit=${limit}${kind ? `&kind=${kind}` : ''}`)).data,
  previewBroadcast: async (audience, filters) => (await call('POST', '/admin/messages/broadcast/preview', { audience, filters })).data,
  sendBroadcast: (audience, filters, message) => call('POST', '/admin/messages/broadcast', { audience, filters, message })
};

/** Open a prepared wa.me link in a new tab (staff press send in WhatsApp) */
export const openWhatsApp = (link) => {
  if (link) window.open(link, '_blank', 'noopener,noreferrer');
};
