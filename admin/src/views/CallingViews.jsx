/**
 * ============================================================================
 * VIEW: CALLING (CallingViews.jsx)  -  Phase 3
 * ============================================================================
 * Call list (mine / follow-ups due / not called / unassigned / all), assigning
 * leads to callers, "Log call" with result + note + follow-up, call history,
 * and the daily caller report. The backend enforces every rule.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  PhoneCall, PhoneOutgoing, X, RefreshCw, Search, Shuffle, ClipboardList, BarChart3, History, MessageCircle, CalendarClock
} from 'lucide-react';
import { callingModel } from '../models/callingModel';
import { realtimeAdminService } from '../services/realtimeAdminService';

const inputCls = 'w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:border-blue-500';
const btnPrimary = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer';
const btnGhost = 'flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer disabled:opacity-50';
const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs';

const STATUS_STYLE = {
  '': 'bg-slate-100 text-slate-600',
  interested: 'bg-emerald-50 text-emerald-700 border border-emerald-100',
  call_later: 'bg-amber-50 text-amber-700 border border-amber-100',
  not_picked: 'bg-orange-50 text-orange-700 border border-orange-100',
  not_interested: 'bg-rose-50 text-rose-700 border border-rose-100',
  counselling_ready: 'bg-blue-50 text-blue-700 border border-blue-100'
};
const FALLBACK_STATUSES = [
  { key: 'interested', label: 'Interested' },
  { key: 'call_later', label: 'Call later' },
  { key: 'not_picked', label: 'Did not pick' },
  { key: 'not_interested', label: 'Not interested' },
  { key: 'counselling_ready', label: 'Ready for counselling' }
];

const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const todayKey = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
/** value for <input type="datetime-local"> in the browser's own time */
const toLocalInput = (d) => {
  const x = new Date(d);
  return new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const tomorrowAt11 = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(11, 0, 0, 0);
  return toLocalInput(d);
};

function Modal({ title, onClose, children }) {
  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" onMouseDown={onClose}>
      <div className={`${card} w-full max-w-xl max-h-[90vh] overflow-y-auto p-5`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-black text-slate-900 dark:text-white">{title}</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

function StatusBadge({ status, statuses }) {
  const label = status ? (statuses.find((s) => s.key === status)?.label || status) : 'Not called';
  return <span className={`inline-block px-2 py-0.5 rounded-lg text-[10.5px] font-black whitespace-nowrap ${STATUS_STYLE[status] || STATUS_STYLE['']}`}>{label}</span>;
}

// ---------------------------------------------------------------------------
// LOG CALL MODAL (result + note + follow-up, with history)
// ---------------------------------------------------------------------------
function LogCallModal({ lead, statuses, onClose, onSaved }) {
  const [status, setStatus] = useState('');
  const [note, setNote] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [history, setHistory] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    callingModel.history(lead.id).then(setHistory).catch(() => setHistory([]));
  }, [lead.id]);

  const choose = (key) => {
    setStatus(key);
    if (key === 'not_interested') setFollowUp('');
    else if (!followUp && (key === 'call_later' || key === 'not_picked' || key === 'interested')) setFollowUp(tomorrowAt11());
  };

  const save = async (e) => {
    e.preventDefault();
    if (!status) return setError('Call ka result chunein');
    setSaving(true);
    setError('');
    try {
      const res = await callingModel.logCall(lead.id, {
        status, note, followUpAt: followUp ? new Date(followUp).toISOString() : null
      });
      onSaved(res.message, res.data);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Log call · ${lead.name}`} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-2 mb-4 text-xs">
        <a href={`tel:+91${lead.phone}`} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
          <PhoneOutgoing className="w-3.5 h-3.5" /> +91 {lead.phone}
        </a>
        <a href={`https://wa.me/91${lead.phone}`} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-200 text-emerald-700 font-bold hover:bg-emerald-50">
          <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
        </a>
        <span className="text-slate-500 font-semibold">{lead.course}{lead.city ? ` · ${lead.city}` : ''} · {lead.leadId}</span>
      </div>

      <form onSubmit={save} className="space-y-3">
        <div>
          <span className="text-[11px] font-bold text-slate-500">Call result</span>
          <div className="mt-1 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {statuses.map((s) => (
              <button
                type="button"
                key={s.key}
                onClick={() => choose(s.key)}
                className={`px-2 py-2 rounded-xl text-[11px] font-black border transition-colors cursor-pointer ${
                  status === s.key ? `${STATUS_STYLE[s.key]} ring-2 ring-offset-1 ring-blue-300` : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="text-[11px] font-bold text-slate-500">Note (kya baat hui)</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} className={`${inputCls} mt-1`} placeholder="e.g. Evening batch chahiye, fees EMI mein" />
        </label>
        {status !== 'not_interested' && (
          <label className="block">
            <span className="text-[11px] font-bold text-slate-500">Next follow-up {status === 'call_later' || status === 'not_picked' ? '(khaali chhodne par kal 11 baje)' : '(optional)'}</span>
            <input type="datetime-local" value={followUp} onChange={(e) => setFollowUp(e.target.value)} className={`${inputCls} mt-1`} />
          </label>
        )}
        {error && <div className="px-3 py-2 rounded-xl text-xs font-bold bg-rose-50 text-rose-700 border border-rose-100">{error}</div>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={btnGhost}>Cancel</button>
          <button type="submit" disabled={saving} className={btnPrimary}><PhoneCall className="w-3.5 h-3.5" />{saving ? 'Saving…' : 'Save call'}</button>
        </div>
      </form>

      <div className="mt-5">
        <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mb-2"><History className="w-3.5 h-3.5" /> Call history</h4>
        {history === null ? (
          <div className="text-xs text-slate-400">Loading…</div>
        ) : history.length === 0 ? (
          <div className="text-xs text-slate-400">Abhi tak koi call nahi.</div>
        ) : (
          <ol className="space-y-2">
            {history.map((h, i) => (
              <li key={i} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <StatusBadge status={h.status} statuses={statuses} />
                  <span className="text-[10.5px] font-semibold text-slate-500">{fmtDateTime(h.at)} · {h.byName}</span>
                </div>
                {h.note && <p className="mt-1 text-slate-700 dark:text-slate-200">{h.note}</p>}
                {h.followUpAt && <p className="mt-0.5 text-[10.5px] font-semibold text-amber-700">Follow-up: {fmtDateTime(h.followUpAt)}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// CALL LIST
// ---------------------------------------------------------------------------
function CallList({ onMessage }) {
  const [view, setView] = useState('');
  const [q, setQ] = useState('');
  const [callStatus, setCallStatus] = useState('');
  const [caller, setCaller] = useState('');
  const [data, setData] = useState({ data: [], counts: {}, statuses: FALLBACK_STATUSES, isManager: false, view: '' });
  const [callers, setCallers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [logFor, setLogFor] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await callingModel.queue({ view, q: q.trim(), callStatus, caller });
      setData({ ...res, statuses: res.statuses?.length ? res.statuses : FALLBACK_STATUSES });
      if (!view) setView(res.view);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [view, q, callStatus, caller]);

  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, q]);
  useEffect(() => realtimeAdminService.subscribe('leads_updated', () => load()), [load]);
  useEffect(() => { if (data.isManager) callingModel.callers().then(setCallers).catch(() => setCallers([])); }, [data.isManager]);

  const manager = data.isManager;
  const tabs = useMemo(() => [
    { key: 'mine', label: 'My leads' },
    { key: 'due', label: 'Follow-ups due' },
    { key: 'fresh', label: 'Not called yet' },
    ...(manager ? [{ key: 'unassigned', label: 'Unassigned' }, { key: 'all', label: 'All' }] : [])
  ], [manager]);

  const assign = async (lead, adminId) => {
    try {
      const res = await callingModel.assign(lead.id, adminId);
      onMessage({ type: 'ok', text: res.message });
      load();
    } catch (err) {
      onMessage({ type: 'error', text: err.message });
    }
  };

  const autoAssign = async () => {
    setBusy(true);
    try {
      const res = await callingModel.autoAssign();
      onMessage({ type: res.assigned ? 'ok' : 'error', text: res.message });
      load();
    } catch (err) {
      onMessage({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const now = Date.now();

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setView(t.key)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
              view === t.key ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label} <span className={view === t.key ? 'text-blue-100' : 'text-slate-400'}>({data.counts?.[t.key] ?? 0})</span>
          </button>
        ))}
        <div className="flex-1" />
        {manager && (
          <button onClick={autoAssign} disabled={busy} className={btnGhost} title="Unassigned leads ko callers mein bari-bari baant do">
            <Shuffle className="w-3.5 h-3.5" /> {busy ? 'Assigning…' : 'Auto-assign'}
          </button>
        )}
        <button onClick={load} className={btnGhost}><RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh</button>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, mobile, lead ID, course, city…" className={`${inputCls} pl-8`} />
        </div>
        <select value={callStatus} onChange={(e) => setCallStatus(e.target.value)} className={`${inputCls} w-auto`}>
          <option value="">All call results</option>
          <option value="none">Not called</option>
          {data.statuses.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        {manager && (
          <select value={caller} onChange={(e) => setCaller(e.target.value)} className={`${inputCls} w-auto`}>
            <option value="">All callers</option>
            {callers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
      </div>

      {error && <div className="px-3 py-2 rounded-xl text-xs font-bold bg-rose-50 text-rose-700 border border-rose-100">{error}</div>}

      <div className={`${card} overflow-x-auto`}>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[10.5px] uppercase tracking-wider text-slate-500 border-b border-slate-100 dark:border-slate-800">
              <th className="px-4 py-3">Lead</th>
              <th className="px-4 py-3">Course</th>
              <th className="px-4 py-3">Caller</th>
              <th className="px-4 py-3">Last call</th>
              <th className="px-4 py-3">Follow-up</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {!loading && data.data.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400 font-semibold">Is list mein koi lead nahi.</td></tr>
            )}
            {data.data.map((l) => {
              const overdue = l.followUpAt && new Date(l.followUpAt).getTime() < now;
              return (
                <tr key={l.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <div className="font-black text-slate-900 dark:text-white">{l.name}</div>
                    <a href={`tel:+91${l.phone}`} className="font-mono font-bold text-blue-700 hover:underline">+91 {l.phone}</a>
                    <div className="text-[10.5px] text-slate-400 font-semibold">{l.leadId} · {fmtDateTime(l.createdAt)}{l.studentId ? ` · ${l.studentId}` : ''}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-700 dark:text-slate-200 max-w-[180px] truncate" title={l.course}>{l.course || '—'}</div>
                    <div className="text-[10.5px] text-slate-400">{l.city || '—'} · {l.branchCode}</div>
                  </td>
                  <td className="px-4 py-3">
                    {manager ? (
                      <select value={l.assignedTo || ''} onChange={(e) => assign(l, e.target.value)} className={`${inputCls} py-1.5 w-[150px]`}>
                        <option value="">— Unassigned —</option>
                        {l.assignedTo && !callers.some((c) => String(c.id) === String(l.assignedTo)) && <option value={l.assignedTo}>{l.assignedName}</option>}
                        {callers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.isCaller ? '' : ` (${c.roleName})`}</option>)}
                      </select>
                    ) : (
                      <span className="font-semibold text-slate-700">{l.assignedName || '—'}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={l.callStatus} statuses={data.statuses} />
                    {l.lastCall?.note && <div className="mt-1 text-[10.5px] text-slate-500 max-w-[200px] truncate" title={l.lastCall.note}>{l.lastCall.note}</div>}
                    {l.callCount > 0 && <div className="text-[10px] text-slate-400 font-semibold">{l.callCount} call{l.callCount === 1 ? '' : 's'} · {fmtDateTime(l.lastCallAt)}</div>}
                  </td>
                  <td className="px-4 py-3">
                    {l.followUpAt ? (
                      <span className={`inline-flex items-center gap-1 font-bold ${overdue ? 'text-rose-600' : 'text-amber-700'}`}>
                        <CalendarClock className="w-3.5 h-3.5" />{fmtDateTime(l.followUpAt)}{overdue ? ' · due' : ''}
                      </span>
                    ) : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => setLogFor(l)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black cursor-pointer">
                      <PhoneCall className="w-3.5 h-3.5" /> Log call
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {data.total > data.data.length && <p className="text-[11px] text-slate-400 font-semibold">Pehli {data.data.length} leads dikh rahi hain ({data.total} mein se). Search ya filter se chhota karein.</p>}

      {logFor && (
        <LogCallModal
          lead={logFor}
          statuses={data.statuses}
          onClose={() => setLogFor(null)}
          onSaved={(text) => { onMessage({ type: 'ok', text }); load(); }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// DAILY CALLER REPORT
// ---------------------------------------------------------------------------
function CallerReport() {
  const [date, setDate] = useState(todayKey());
  const [rep, setRep] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    callingModel.report({ date }).then(setRep).catch((e) => setError(e.message));
  }, [date]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => realtimeAdminService.subscribe('leads_updated', () => load()), [load]);

  const statuses = rep?.statuses?.length ? rep.statuses : FALLBACK_STATUSES;
  const t = rep?.totals || { calls: 0, leadsCalled: 0, byStatus: {} };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input type="date" value={date} max={todayKey()} onChange={(e) => setDate(e.target.value)} className={`${inputCls} w-auto`} />
        <button onClick={load} className={btnGhost}><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
        {rep?.unassigned > 0 && <span className="text-[11px] font-bold text-amber-700">{rep.unassigned} lead abhi kisi caller ko nahi di gayi</span>}
      </div>
      {error && <div className="px-3 py-2 rounded-xl text-xs font-bold bg-rose-50 text-rose-700 border border-rose-100">{error}</div>}

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        <div className={`${card} p-3`}><div className="text-[10.5px] font-bold text-slate-500">Total calls</div><div className="text-xl font-black text-slate-900 dark:text-white">{t.calls}</div></div>
        <div className={`${card} p-3`}><div className="text-[10.5px] font-bold text-slate-500">Leads called</div><div className="text-xl font-black text-slate-900 dark:text-white">{t.leadsCalled}</div></div>
        {statuses.map((s) => (
          <div key={s.key} className={`${card} p-3`}>
            <div className="text-[10.5px] font-bold text-slate-500">{s.label}</div>
            <div className="text-xl font-black text-slate-900 dark:text-white">{t.byStatus?.[s.key] || 0}</div>
          </div>
        ))}
      </div>

      <div className={`${card} overflow-x-auto`}>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[10.5px] uppercase tracking-wider text-slate-500 border-b border-slate-100 dark:border-slate-800">
              <th className="px-4 py-3">Caller</th>
              <th className="px-4 py-3 text-right">Calls</th>
              <th className="px-4 py-3 text-right">Leads</th>
              {statuses.map((s) => <th key={s.key} className="px-3 py-3 text-right">{s.label}</th>)}
              <th className="px-4 py-3 text-right">Open leads</th>
              <th className="px-4 py-3 text-right">Not called</th>
              <th className="px-4 py-3 text-right">Follow-ups due</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {rep && rep.data.length === 0 && (
              <tr><td colSpan={6 + statuses.length} className="px-4 py-10 text-center text-slate-400 font-semibold">Is din koi call nahi hui.</td></tr>
            )}
            {rep?.data.map((c) => (
              <tr key={String(c.id)}>
                <td className="px-4 py-3 font-black text-slate-900 dark:text-white">{c.name}</td>
                <td className="px-4 py-3 text-right font-black">{c.calls}</td>
                <td className="px-4 py-3 text-right">{c.leadsCalled}</td>
                {statuses.map((s) => <td key={s.key} className="px-3 py-3 text-right text-slate-600">{c.byStatus?.[s.key] || 0}</td>)}
                <td className="px-4 py-3 text-right">{c.assignedOpen}</td>
                <td className="px-4 py-3 text-right">{c.notCalledYet}</td>
                <td className={`px-4 py-3 text-right font-bold ${c.dueNow ? 'text-rose-600' : ''}`}>{c.dueNow}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// PAGE
// ---------------------------------------------------------------------------
export function CallingView() {
  const [tab, setTab] = useState('list');
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    if (!msg) return undefined;
    const t = setTimeout(() => setMsg(null), 4000);
    return () => clearTimeout(t);
  }, [msg]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2"><PhoneCall className="w-5 h-5 text-emerald-600" /> Calling</h1>
          <p className="text-xs font-semibold text-slate-500 mt-0.5">Nayi enquiry apne aap callers mein bari-bari baant di jaati hai. Har call ka result aur follow-up yahan save karein.</p>
        </div>
        <div className="flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
          <button onClick={() => setTab('list')} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${tab === 'list' ? 'bg-white dark:bg-slate-900 text-blue-700 shadow-sm' : 'text-slate-600'}`}><ClipboardList className="w-3.5 h-3.5" /> Call list</button>
          <button onClick={() => setTab('report')} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${tab === 'report' ? 'bg-white dark:bg-slate-900 text-blue-700 shadow-sm' : 'text-slate-600'}`}><BarChart3 className="w-3.5 h-3.5" /> Daily report</button>
        </div>
      </div>

      {msg?.text && (
        <div className={`px-3 py-2 rounded-xl text-xs font-bold ${msg.type === 'error' ? 'bg-rose-50 text-rose-700 border border-rose-100' : 'bg-emerald-50 text-emerald-700 border border-emerald-100'}`}>{msg.text}</div>
      )}

      {tab === 'list' ? <CallList onMessage={setMsg} /> : <CallerReport />}
    </div>
  );
}
