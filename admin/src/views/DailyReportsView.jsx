/**
 * Management / Daily Reports.
 *  - Every staff member (counsellor, teacher, caller, finance, ...): send today's work report.
 *  - Master Admin (and roles with Staff & Access view): see everyone's reports, who has not sent one,
 *    and mark them as read.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ClipboardList, Send, CheckCircle2, X, RefreshCw, Search, Clock, AlertTriangle,
  CalendarDays, Eye, UserX, Users
} from 'lucide-react';
import { dailyReportModel } from '../models/dailyReportModel';
import { useAuth } from '../context/AuthContext';
import { realtimeAdminService } from '../services/realtimeAdminService';

const istKey = (d) => new Date(d.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const daysAgo = (n) => istKey(new Date(Date.now() - n * 24 * 3600 * 1000));
const dayLabel = (key) => {
  if (key === daysAgo(0)) return 'Today';
  if (key === daysAgo(1)) return 'Yesterday';
  return new Date(`${key}T00:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
};
const timeOf = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '');

const field = 'w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium text-slate-800 outline-none focus:border-blue-400 focus:bg-white resize-y';

// ---------------------------------------------------------------------------
// SUCCESS POPUP
// ---------------------------------------------------------------------------
function SuccessPopup({ text, onClose }) {
  useEffect(() => {
    const t = setTimeout(onClose, 4000);
    return () => clearTimeout(t);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-950/40 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-white rounded-3xl p-7 max-w-sm w-full text-center shadow-2xl border border-emerald-100 animate-modal-slide-up" onClick={(e) => e.stopPropagation()}>
        <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 className="w-9 h-9" />
        </div>
        <h3 className="text-lg font-black text-slate-900">{text}</h3>
        <p className="text-xs font-semibold text-slate-500 mt-1.5">Master Admin can now see your report.</p>
        <button onClick={onClose} className="mt-5 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold cursor-pointer">
          OK
        </button>
      </div>
    </div>,
    document.body
  );
}

// ---------------------------------------------------------------------------
// ONE REPORT CARD
// ---------------------------------------------------------------------------
function ReportCard({ r, showPerson, onSeen }) {
  return (
    <div className={`bg-white rounded-2xl border p-4 sm:p-5 space-y-3 text-sm ${showPerson && !r.seenAt ? 'border-blue-200 shadow-sm' : 'border-slate-200/80'}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {showPerson && (
          <>
            <span className="font-extrabold text-slate-900">{r.name}</span>
            {r.roleName && <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100 text-[11px] font-bold">{r.roleName}</span>}
            {r.branchCode && <span className="text-[11px] font-mono font-bold text-slate-400">{r.branchCode}</span>}
          </>
        )}
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
          <CalendarDays className="w-3.5 h-3.5" /> {dayLabel(r.day)} · sent {timeOf(r.submittedAt)}
          {r.editCount ? ` (edited ${r.editCount}×)` : ''}
        </span>
        {r.hoursWorked !== null && r.hoursWorked !== undefined && (
          <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-600"><Clock className="w-3.5 h-3.5" /> {r.hoursWorked} h</span>
        )}
        <span className="ml-auto">
          {r.seenAt ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700"><Eye className="w-3.5 h-3.5" /> Seen{r.seenByName ? ` by ${r.seenByName}` : ''}</span>
          ) : showPerson && onSeen ? (
            <button onClick={() => onSeen(r)} className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-extrabold cursor-pointer">Mark as read</button>
          ) : (
            <span className="text-[11px] font-bold text-amber-600">Not seen yet</span>
          )}
        </span>
      </div>

      <div>
        <p className="text-[11px] font-black uppercase tracking-wide text-slate-400 mb-1">Work done</p>
        <p className="text-slate-800 font-medium whitespace-pre-wrap break-words">{r.workDone}</p>
      </div>
      {r.issues && (
        <div className="bg-rose-50/60 border border-rose-100 rounded-xl p-3">
          <p className="text-[11px] font-black uppercase tracking-wide text-rose-500 mb-1 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> Problems / help needed</p>
          <p className="text-slate-800 font-medium whitespace-pre-wrap break-words">{r.issues}</p>
        </div>
      )}
      {r.tomorrowPlan && (
        <div>
          <p className="text-[11px] font-black uppercase tracking-wide text-slate-400 mb-1">Plan for tomorrow</p>
          <p className="text-slate-700 font-medium whitespace-pre-wrap break-words">{r.tomorrowPlan}</p>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// MY REPORT (every staff member)
// ---------------------------------------------------------------------------
function MyDailyReport({ compact = false }) {
  const { user } = useAuth();
  const [mine, setMine] = useState(null);
  const [form, setForm] = useState({ workDone: '', issues: '', tomorrowPlan: '', hoursWorked: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    try {
      const d = await dailyReportModel.mine();
      setMine(d);
      if (d.todayReport) {
        setForm({
          workDone: d.todayReport.workDone || '',
          issues: d.todayReport.issues || '',
          tomorrowPlan: d.todayReport.tomorrowPlan || '',
          hoursWorked: d.todayReport.hoursWorked ?? ''
        });
      }
    } catch (err) {
      setError(err.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    if (form.workDone.trim().length < 5) { setError('Please write what you did today.'); return; }
    setSaving(true);
    setError('');
    try {
      const res = await dailyReportModel.submit(form);
      setSuccess(res.message || 'Your report submitted successfully');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const sentToday = Boolean(mine?.todayReport);
  const past = (mine?.data || []).filter((r) => r.day !== mine?.today);

  return (
    <div className="space-y-5">
      <form onSubmit={submit} className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-blue-600" /> {compact ? 'My report for today' : 'Daily Work Report'}
            </h2>
            <p className="text-xs font-semibold text-slate-500">
              {dayLabel(daysAgo(0))} · {user?.name || 'Staff'} · goes to Master Admin
            </p>
          </div>
          {sentToday ? (
            <span className="inline-flex items-center gap-1.5 self-start px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-black">
              <CheckCircle2 className="w-4 h-4" /> Sent today at {timeOf(mine.todayReport.submittedAt)}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 self-start px-3 py-1.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-xs font-black">
              <Clock className="w-4 h-4" /> Not sent yet today
            </span>
          )}
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs font-extrabold text-slate-700">What did you do today? <span className="text-rose-500">*</span></span>
          <textarea value={form.workDone} onChange={set('workDone')} rows={5} maxLength={3000} className={field}
            placeholder={'e.g.\n• Called 25 students, 6 interested\n• Took MERN batch class (React hooks)\n• 2 admissions done'} />
        </label>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-xs font-extrabold text-slate-700">Problems / help needed</span>
            <textarea value={form.issues} onChange={set('issues')} rows={3} maxLength={1500} className={field} placeholder="Anything blocking your work (optional)" />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-extrabold text-slate-700">Plan for tomorrow</span>
            <textarea value={form.tomorrowPlan} onChange={set('tomorrowPlan')} rows={3} maxLength={1500} className={field} placeholder="What you will do tomorrow (optional)" />
          </label>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="space-y-1.5">
            <span className="block text-xs font-extrabold text-slate-700">Hours worked</span>
            <input type="number" min="0" max="24" step="0.5" value={form.hoursWorked} onChange={set('hoursWorked')}
              className="w-28 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-800 outline-none focus:border-blue-400" placeholder="e.g. 8" />
          </label>
          <button type="submit" disabled={saving}
            className="ml-auto inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 text-white text-sm font-black shadow-md cursor-pointer">
            <Send className="w-4 h-4" /> {saving ? 'Sending…' : sentToday ? 'Update report' : 'Submit report'}
          </button>
        </div>
        {error && <p className="text-xs font-bold text-rose-600">{error}</p>}
      </form>

      {!compact && past.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-black text-slate-700 px-1">My earlier reports</h3>
          {past.map((r) => <ReportCard key={r.id} r={r} showPerson={false} />)}
        </div>
      )}

      {success && <SuccessPopup text={success} onClose={() => setSuccess('')} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// ALL REPORTS (Master Admin)
// ---------------------------------------------------------------------------
const RANGES = [
  { key: 'today', label: 'Today', from: () => daysAgo(0), to: () => daysAgo(0) },
  { key: 'yesterday', label: 'Yesterday', from: () => daysAgo(1), to: () => daysAgo(1) },
  { key: '7d', label: '7 days', from: () => daysAgo(6), to: () => daysAgo(0) },
  { key: '30d', label: '30 days', from: () => daysAgo(29), to: () => daysAgo(0) }
];

function AllDailyReports() {
  const [range, setRange] = useState('today');
  const [from, setFrom] = useState(daysAgo(0));
  const [to, setTo] = useState(daysAgo(0));
  const [by, setBy] = useState('');
  const [role, setRole] = useState('');
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const pickRange = (key) => {
    const r = RANGES.find((x) => x.key === key);
    setRange(key);
    if (r) { setFrom(r.from()); setTo(r.to()); }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await dailyReportModel.list({ from, to, by, role, q }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [from, to, by, role, q]);
  useEffect(() => {
    const t = setTimeout(load, q ? 350 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  // live refresh when someone sends a report
  useEffect(() => realtimeAdminService.subscribe('daily_reports_updated', () => load()), [load]);

  const markSeen = async (r) => {
    try {
      const res = await dailyReportModel.seen(r.id);
      setData((d) => ({ ...d, unseen: Math.max(0, (d.unseen || 0) - 1), data: d.data.map((x) => (x.id === r.id ? res.data : x)) }));
    } catch (err) {
      setError(err.message);
    }
  };

  const rows = data?.data || [];
  const grouped = useMemo(() => {
    const m = new Map();
    rows.forEach((r) => { if (!m.has(r.day)) m.set(r.day, []); m.get(r.day).push(r); });
    return [...m.entries()];
  }, [rows]);
  const singleDay = from === to;

  return (
    <div className="space-y-5">
      <div className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-blue-600" /> Management Reports
            </h1>
            <p className="text-xs font-semibold text-slate-500">Daily work reports sent by every staff member (counsellors, teachers, calling team, finance…)</p>
          </div>
          <button onClick={load} className="inline-flex items-center gap-1.5 self-start px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold border border-slate-200 cursor-pointer">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-2xl border border-slate-200/80">
            {RANGES.map((r) => (
              <button key={r.key} onClick={() => pickRange(r.key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${range === r.key ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
                {r.label}
              </button>
            ))}
          </div>
          <input type="date" value={from} max={to} onChange={(e) => { setRange('custom'); setFrom(e.target.value); }}
            className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white" />
          <span className="text-xs font-bold text-slate-400">to</span>
          <input type="date" value={to} min={from} onChange={(e) => { setRange('custom'); setTo(e.target.value); }}
            className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white" />
          <select value={role} onChange={(e) => setRole(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-white cursor-pointer">
            <option value="">All roles</option>
            {(data?.roles || []).map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <select value={by} onChange={(e) => setBy(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-white cursor-pointer">
            <option value="">All staff</option>
            {(data?.staff || []).map((s) => <option key={s.id} value={s.id}>{s.name}{s.roleName ? ` (${s.roleName})` : ''}</option>)}
          </select>
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or words in reports"
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white outline-none focus:border-blue-400" />
          </div>
        </div>
      </div>

      {error && <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold rounded-2xl p-3">{error}</div>}

      {/* TOTALS */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Reports received', value: rows.length, icon: ClipboardList, cls: 'text-blue-600 bg-blue-50' },
          { label: 'Not read yet', value: data?.unseen || 0, icon: Eye, cls: 'text-indigo-600 bg-indigo-50' },
          { label: singleDay ? 'Not sent' : 'Staff', value: singleDay ? (data?.missing || []).length : (data?.staff || []).length, icon: singleDay ? UserX : Users, cls: 'text-amber-600 bg-amber-50' },
          { label: 'With problems', value: rows.filter((r) => r.issues).length, icon: AlertTriangle, cls: 'text-rose-600 bg-rose-50' }
        ].map((t) => (
          <div key={t.label} className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center gap-3">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${t.cls}`}><t.icon className="w-4 h-4" /></div>
            <div>
              <p className="text-lg font-black text-slate-900 leading-none">{t.value}</p>
              <p className="text-[11px] font-bold text-slate-500 mt-1">{t.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* WHO HAS NOT SENT (single day) */}
      {singleDay && (data?.missing || []).length > 0 && !by && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4">
          <p className="text-xs font-black text-amber-800 mb-2 flex items-center gap-1.5"><UserX className="w-4 h-4" /> Not sent for {dayLabel(from)}</p>
          <div className="flex flex-wrap gap-1.5">
            {data.missing.filter((s) => !role || s.roleName === role).map((s) => (
              <span key={s.id} className="px-2.5 py-1 rounded-full bg-white border border-amber-200 text-[11px] font-bold text-slate-700">
                {s.name}{s.roleName ? <span className="text-slate-400 font-semibold"> · {s.roleName}</span> : null}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* REPORTS BY DAY */}
      {!loading && rows.length === 0 && (
        <div className="bg-white p-10 rounded-3xl border border-slate-200/80 text-center">
          <ClipboardList className="w-6 h-6 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-black text-slate-800">No reports in this period</p>
          <p className="text-xs font-semibold text-slate-500 mt-1">Staff send their report from "Daily Reports" in their own login.</p>
        </div>
      )}
      {grouped.map(([day, list]) => (
        <div key={day} className="space-y-3">
          {!singleDay && <h3 className="text-sm font-black text-slate-700 px-1">{dayLabel(day)} · {list.length} report{list.length === 1 ? '' : 's'}</h3>}
          {list.map((r) => <ReportCard key={r.id} r={r} showPerson onSeen={markSeen} />)}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// PAGE
// ---------------------------------------------------------------------------
export function DailyReportsView() {
  const { can, user } = useAuth();
  const seesAll = Boolean(user?.access?.isOwner || can('staff', 'view'));
  const [tab, setTab] = useState(seesAll ? 'all' : 'mine');

  if (!seesAll) return <MyDailyReport />;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-2xl border border-slate-200/80 w-fit">
        {[{ k: 'all', l: 'All staff reports' }, { k: 'mine', l: 'My report' }].map((t) => (
          <button key={t.k} onClick={() => setTab(t.k)}
            className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer ${tab === t.k ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
            {t.l}
          </button>
        ))}
      </div>
      {tab === 'all' ? <AllDailyReports /> : <MyDailyReport />}
    </div>
  );
}
