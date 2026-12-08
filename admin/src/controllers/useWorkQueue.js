/**
 * Shared live work queue (GET /api/admin/notifications/summary).
 * One fetch feeds both the sidebar badge and the Notifications screen.
 * Refreshes on related realtime events (debounced) and every 60s as a fallback.
 */
import { useEffect, useState } from 'react';
import { apiFetch } from '../models/apiClient';
import { realtimeAdminService } from '../services/realtimeAdminService';

const RELATED = [
  'admissions_updated', 'finance_updated', 'attendance', 'leads_updated',
  'chat_updated', 'payroll_updated', 'students_updated', 'leave_updated', 'idcards_updated'
];

let state = { data: null, error: '', loading: false };
const listeners = new Set();
let timer = null;
let poll = null;
let offRealtime = null;

const emit = () => listeners.forEach((fn) => fn(state));

export async function loadWorkQueue() {
  state = { ...state, loading: true };
  emit();
  try {
    const res = await apiFetch('/admin/notifications/summary');
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) throw new Error(json.message || `Request failed (${res.status})`);
    state = { data: json.data, error: '', loading: false };
  } catch (err) {
    state = { ...state, error: err.message || 'Could not load', loading: false };
  }
  emit();
}

const soon = () => { clearTimeout(timer); timer = setTimeout(loadWorkQueue, 800); };

function start() {
  loadWorkQueue();
  offRealtime = realtimeAdminService.subscribe('all', (ev) => {
    if (ev?.type && !RELATED.includes(ev.type)) return;
    soon();
  });
  poll = setInterval(loadWorkQueue, 60000);
}

function stop() {
  clearTimeout(timer);
  clearInterval(poll);
  if (offRealtime) offRealtime();
  offRealtime = null;
}

export function useWorkQueue() {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    if (listeners.size === 1) start();
    else setS(state);
    return () => {
      listeners.delete(setS);
      if (listeners.size === 0) stop();
    };
  }, []);
  return { ...s, reload: loadWorkQueue };
}
