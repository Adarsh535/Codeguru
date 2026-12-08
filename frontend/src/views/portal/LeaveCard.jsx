'use client';
/**
 * Student leave requests (My Batch → Attendance).
 * Ask for leave, see the teacher's reply, cancel while it is still waiting.
 * Backend: /api/attendance/me/leaves (leaveController.js)
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Plane, Send, X, Loader2, CheckCircle2, XCircle, Clock } from 'lucide-react';
import { apiFetch } from '../../models/apiClient';

const card = 'bg-white rounded-2xl border border-slate-200/80 shadow-2xs';
const input = 'w-full mt-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white focus:outline-none focus:border-blue-500';
const TYPES = { sick: 'Sick / health', family: 'Family work', exam: 'School / college exam', other: 'Other' };
const STATUS = {
  pending: { label: 'Waiting', cls: 'bg-amber-50 text-amber-800 border-amber-200', icon: Clock },
  approved: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle2 },
  rejected: { label: 'Not approved', cls: 'bg-rose-50 text-rose-700 border-rose-200', icon: XCircle },
  cancelled: { label: 'Cancelled', cls: 'bg-slate-100 text-slate-500 border-slate-200', icon: X }
};
const shift = (k, n) => { const d = new Date(`${k}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const day = (k) => new Date(`${k}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

const call = async (method, path, body) => {
  const res = await apiFetch(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.message || 'Something went wrong');
  return data;
};

export default function LeaveCard() {
  const [info, setInfo] = useState(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ from: '', to: '', type: 'sick', reason: '', batchId: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = useCallback(() => call('GET', '/attendance/me/leaves').then(setInfo).catch((e) => setMsg({ ok: false, text: e.message })), []);
  useEffect(() => { load(); }, [load]);

  const start = () => {
    const t = info?.today || new Date().toISOString().slice(0, 10);
    setForm({ from: t, to: t, type: 'sick', reason: '', batchId: '' });
    setMsg(null);
    setOpen(true);
  };
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value, ...(k === 'from' && f.to < e.target.value ? { to: e.target.value } : {}) }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const r = await call('POST', '/attendance/me/leaves', form);
      setMsg({ ok: true, text: r.message });
      setOpen(false);
      load();
    } catch (err) {
      setMsg({ ok: false, text: err.message });
    }
    setBusy(false);
  };
  const cancel = async (id) => {
    if (!window.confirm('Cancel this leave request?')) return;
    try { await call('POST', `/attendance/me/leaves/${id}/cancel`); load(); } catch (e) { setMsg({ ok: false, text: e.message }); }
  };

  if (!info) return null;
  if (!info.batches.length && !info.data.length) return null;
  const t = info.today;
  const lim = info.limits || { backDays: 7, aheadDays: 60 };

  return (
    <div className={`${card} p-5 space-y-4`}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2"><Plane className="w-4 h-4 text-amber-600" /> Leave</h3>
          <p className="text-[11px] text-slate-500">Can’t come to class? Ask for leave here. Approved days show as “Leave”, not “Absent”.</p>
        </div>
        {!open && info.batches.length > 0 && (
          <button onClick={start} className="shrink-0 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer">Ask for leave</button>
        )}
      </div>

      {msg && <div className={`p-3 rounded-xl text-xs font-semibold ${msg.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{msg.text}</div>}

      {open && (
        <form onSubmit={submit} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-2 gap-3 text-xs">
          <label className="font-semibold text-slate-600">From
            <input type="date" required value={form.from} min={shift(t, -lim.backDays)} max={shift(t, lim.aheadDays)} onChange={set('from')} className={input} />
          </label>
          <label className="font-semibold text-slate-600">To
            <input type="date" required value={form.to} min={form.from || shift(t, -lim.backDays)} max={shift(t, lim.aheadDays)} onChange={set('to')} className={input} />
          </label>
          <label className="font-semibold text-slate-600">Reason type
            <select value={form.type} onChange={set('type')} className={input}>
              {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          {info.batches.length > 1 ? (
            <label className="font-semibold text-slate-600">Batch
              <select value={form.batchId} onChange={set('batchId')} className={input}>
                <option value="">All my batches</option>
                {info.batches.map((b) => <option key={b.id} value={b.id}>{b.code}</option>)}
              </select>
            </label>
          ) : <div />}
          <label className="col-span-2 font-semibold text-slate-600">Reason
            <textarea required minLength={5} maxLength={500} rows={3} value={form.reason} onChange={set('reason')} placeholder="e.g. Fever, doctor said rest for 2 days" className={input} />
          </label>
          <div className="col-span-2 flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 font-bold cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />} Send request
            </button>
          </div>
        </form>
      )}

      {info.data.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {info.data.slice(0, 10).map((l) => {
            const s = STATUS[l.status] || STATUS.pending;
            const Icon = s.icon;
            return (
              <li key={l.id} className="py-3 flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-bold text-slate-900">{day(l.fromDate)}{l.toDate !== l.fromDate ? ` → ${day(l.toDate)}` : ''} <span className="font-normal text-slate-500">· {l.days} class day{l.days === 1 ? '' : 's'}</span></div>
                  <div className="text-[11px] text-slate-600 break-words">{l.reason}</div>
                  {l.status === 'rejected' && l.decisionNote && <div className="text-[11px] text-rose-700">Teacher: {l.decisionNote}</div>}
                  {l.status === 'approved' && l.decisionNote && <div className="text-[11px] text-emerald-700">Teacher: {l.decisionNote}</div>}
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold flex items-center gap-1 ${s.cls}`}><Icon className="w-3 h-3" />{s.label}</span>
                  {l.status === 'pending' && <button onClick={() => cancel(l.id)} className="text-[10px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer">Cancel</button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
