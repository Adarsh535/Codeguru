/**
 * ============================================================================
 * ADMIN MODEL: STUDENT CHAT (chatModel.js)
 * ============================================================================
 * /api/chat — staff side of the student <-> staff conversation (module: chat).
 */

import { apiFetch } from './apiClient';

const parse = async (res) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.message || `Request failed (${res.status})`);
  return data;
};
const send = async (method, path, body) =>
  parse(await apiFetch(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) }));

export const chatModel = {
  threads: async ({ q = '', unread = false } = {}) => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (unread) p.set('unread', '1');
    const s = p.toString();
    return (await send('GET', `/chat/threads${s ? `?${s}` : ''}`)).data || [];
  },
  thread: (studentRef, after) =>
    send('GET', `/chat/threads/${studentRef}${after ? `?after=${encodeURIComponent(after)}` : ''}`),
  send: async (studentRef, text, photo = '') => (await send('POST', `/chat/threads/${studentRef}`, { text, ...(photo ? { photo } : {}) })).data,
  /** Private chat photo → object URL (caller revokes it) */
  photo: async (studentRef, id) => {
    const res = await apiFetch(`/chat/threads/${studentRef}/photos/${id}`);
    if (!res.ok) throw new Error('Photo no longer available');
    return URL.createObjectURL(await res.blob());
  },
  unreadCount: () => send('GET', '/chat/unread-count'),
  searchStudents: async (q = '') => (await send('GET', `/chat/students${q ? `?q=${encodeURIComponent(q)}` : ''}`)).data || []
};
