/**
 * Staff Attendance
 *  - Every staff member: Check in (opens 10:00 AM) / Check out (6:50 PM; earlier needs a reason), own month.
 *  - Master Admin / managers: today's board, monthly sheet, corrections (leave / absent / times), office timings.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Clock, LogIn, LogOut, CheckCircle2, AlertTriangle, CalendarDays, RefreshCw, Users, UserX,
  Coffee, Timer, Pencil, X, Save, Settings2, Download, Search, Plus, Trash2
} from 'lucide-react';
import { staffAttendanceModel } from '../models/staffAttendanceModel';
import { realtimeAdminService } from '../services/realtimeAdminService';
import { useAuth } from '../context/AuthContext';

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
const IST = 'Asia/Kolkata';
const tm = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { timeZone: IST, hour: '2-digit', minute: '2-digit' }) : '—');
const hhmmOf = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { timeZone: IST, hour: '2-digit', minute: '2-digit', hour12: false }) : '');
const dur = (min) => (min ? `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m` : '—');
const istKey = (d = new Date()) => new Date(d.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const t12 = (hhmm) => { if (!hhmm) return ''; const [h, m] = hhmm.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const dayLong = (key) => new Date(`${key}T12:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: IST });
const monthLabel = (m) => new Date(`${m}-01T12:00:00+05:30`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: IST });
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const STATUS = {
  present: { label: 'Present', short: 'P', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', cell: 'bg-emerald-500 text-white' },
  late: { label: 'Late', short: 'L', cls: 'bg-amber-50 text-amber-700 border-amber-200', cell: 'bg-amber-400 text-white' },
  half_day: { label: 'Half day', short: 'H', cls: 'bg-orange-50 text-orange-700 border-orange-200', cell: 'bg-orange-400 text-white' },
  leave: { label: 'Leave', short: 'LV', cls: 'bg-sky-50 text-sky-700 border-sky-200', cell: 'bg-sky-500 text-white' },
  absent: { label: 'Absent', short: 'A', cls: 'bg-rose-50 text-rose-700 border-rose-200', cell: 'bg-rose-500 text-white' },
  holiday: { label: 'Holiday', short: 'HO', cls: 'bg-violet-50 text-violet-700 border-violet-200', cell: 'bg-violet-400 text-white' },
  off: { label: 'Week off', short: 'W', cls: 'bg-slate-100 text-slate-500 border-slate-200', cell: 'bg-slate-200 text-slate-500' },
  pending: { label: 'Not checked in yet', short: '·', cls: 'bg-slate-50 text-slate-500 border-slate-200', cell: 'bg-slate-100 text-slate-400' }
};
const Badge = ({ status, extra }) => {
  if (!status) return <span className="text-[11px] font-bold text-slate-300">—</span>;
  const s = STATUS[status] || STATUS.pending;
  return <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-black whitespace-nowrap ${s.cls}`}>{s.label}{extra}</span>;
};

const card = 'bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-2xs';
const btn = 'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const input = 'px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 outline-none focus:border-blue-400';

function useNow(ms = 1000) {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

function Toast({ msg, onClose }) {
  useEffect(() => { if (!msg) return undefined; const t = setTimeout(onClose, 3500); return () => clearTimeout(t); }, [msg, onClose]);
  if (!msg) return null;
  return createPortal(
    <div className={`fixed top-5 left-1/2 -translate-x-1/2 z-[99999] px-5 py-3 rounded-2xl shadow-2xl text-sm font-extrabold flex items-center gap-2 ${msg.ok ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'}`}>
      {msg.ok ? <CheckCircle2 className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />} {msg.text}
    </div>,
    document.body
  );
}

// ---------------------------------------------------------------------------
// MY ATTENDANCE (every staff member)
// ---------------------------------------------------------------------------
function MyAttendance() {
  const { user } = useAuth();
  const now = useNow();
  const [month, setMonth] = useState(istKey().slice(0, 7));
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const [askReason, setAskReason] = useState(false);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    try { setData(await staffAttendanceModel.me(month)); } catch (e) { setToast({ ok: false, text: e.message }); }
  }, [month]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => realtimeAdminService.subscribe('staff_attendance_updated', () => load()), [load]);
  // re-check every minute (check-in opens at 10:00)
  useEffect(() => { const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);

  const cfg = data?.config;
  const rec = data?.today_record;
  const nowMin = (() => { const x = new Date(now.getTime() + 5.5 * 3600 * 1000); return x.getUTCHours() * 60 + x.getUTCMinutes(); })();
  const toMin = (h) => { const [a, b] = String(h || '0:0').split(':').map(Number); return a * 60 + b; };
  const opensIn = cfg ? toMin(cfg.checkInFrom) - nowMin : 0;
  const workedNow = rec?.checkInAt && !rec?.checkOutAt ? Math.max(0, Math.round((now - new Date(rec.checkInAt)) / 60000)) : rec?.workedMinutes || 0;

  const doCheckIn = async () => {
    setBusy(true);
    try { const r = await staffAttendanceModel.checkIn(); setToast({ ok: true, text: r.message }); await load(); }
    catch (e) { setToast({ ok: false, text: e.message }); }
    finally { setBusy(false); }
  };
  const doCheckOut = async (why = '') => {
    setBusy(true);
    try {
      const r = await staffAttendanceModel.checkOut(why);
      setToast({ ok: true, text: r.message });
      setAskReason(false); setReason('');
      await load();
    } catch (e) {
      if (e.data?.needsReason) setAskReason(true);
      else setToast({ ok: false, text: e.message });
    } finally { setBusy(false); }
  };
  const startCheckOut = () => (data?.checkOutNeedsReason ? setAskReason(true) : doCheckOut());

  if (data?.isOwner) {
    return <div className={`${card} p-6 text-sm font-semibold text-slate-500`}>The Master Admin account does not mark attendance. See your staff in the Today and Month tabs.</div>;
  }

  return (
    <div className="space-y-5">
      <Toast msg={toast} onClose={() => setToast(null)} />

      {/* TODAY CARD */}
      <div className={`${card} p-5 sm:p-6`}>
        <div className="flex flex-col lg:flex-row lg:items-center gap-5 justify-between">
          <div className="space-y-1">
            <p className="text-xs font-bold text-slate-500">{dayLong(istKey(now))}</p>
            <p className="text-4xl font-black text-slate-900 tracking-tight tabular-nums">
              {now.toLocaleTimeString('en-IN', { timeZone: IST, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </p>
            <p className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" /> Office time {cfg?.label || '…'} · late after {t12(cfg?.lateAfter)}
            </p>
            <p className="text-xs font-bold text-slate-700">{user?.name}</p>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-2xl bg-slate-50 border border-slate-100 px-4 py-3">
              <p className="text-[10px] font-black uppercase text-slate-400">Check in</p>
              <p className="text-base font-black text-slate-900">{tm(rec?.checkInAt)}</p>
            </div>
            <div className="rounded-2xl bg-slate-50 border border-slate-100 px-4 py-3">
              <p className="text-[10px] font-black uppercase text-slate-400">Check out</p>
              <p className="text-base font-black text-slate-900">{tm(rec?.checkOutAt)}</p>
            </div>
            <div className="rounded-2xl bg-slate-50 border border-slate-100 px-4 py-3">
              <p className="text-[10px] font-black uppercase text-slate-400">Worked</p>
              <p className="text-base font-black text-slate-900">{dur(workedNow)}</p>
            </div>
          </div>

          <div className="flex flex-col items-stretch gap-2 min-w-[200px]">
            {data?.todayOff && !rec ? (
              <div className="rounded-2xl bg-slate-100 text-slate-600 text-sm font-black px-4 py-3 text-center flex items-center gap-2 justify-center"><Coffee className="w-4 h-4" /> {data.todayOff} · office off</div>
            ) : rec && ['leave', 'holiday', 'absent'].includes(rec.status) && !rec.checkInAt ? (
              <div className="text-center"><Badge status={rec.status} /><p className="text-[11px] text-slate-500 font-semibold mt-1">{rec.note || `Marked by ${rec.editedByName || 'admin'}`}</p></div>
            ) : !rec?.checkInAt ? (
              <>
                <button onClick={doCheckIn} disabled={busy || !data?.canCheckIn}
                  className={`${btn} py-3.5 text-sm bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-md`}>
                  <LogIn className="w-5 h-5" /> {busy ? 'Please wait…' : 'Check in'}
                </button>
                {!data?.canCheckIn && opensIn > 0 && (
                  <p className="text-[11px] font-bold text-amber-700 text-center">Opens at {t12(cfg?.checkInFrom)} (in {Math.floor(opensIn / 60) ? `${Math.floor(opensIn / 60)}h ` : ''}{opensIn % 60}m)</p>
                )}
                {!data?.canCheckIn && opensIn <= 0 && cfg && nowMin >= toMin(cfg.checkOutAt) && (
                  <p className="text-[11px] font-bold text-rose-600 text-center">Office time is over. Ask the admin to correct today.</p>
                )}
              </>
            ) : !rec?.checkOutAt ? (
              <>
                <div className="text-center"><Badge status={rec.status} extra={rec.lateMinutes ? ` · ${rec.lateMinutes} min` : ''} /></div>
                <button onClick={startCheckOut} disabled={busy}
                  className={`${btn} py-3.5 text-sm bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 text-white shadow-md`}>
                  <LogOut className="w-5 h-5" /> {busy ? 'Please wait…' : 'Check out'}
                </button>
                {data?.checkOutNeedsReason && <p className="text-[11px] font-bold text-slate-500 text-center">Check-out time {t12(cfg?.checkOutAt)}. Leaving earlier needs a reason.</p>}
              </>
            ) : (
              <div className="text-center space-y-1">
                <div className="inline-flex items-center gap-1.5 text-emerald-700 text-sm font-black"><CheckCircle2 className="w-5 h-5" /> Done for today</div>
                <div><Badge status={rec.status} /></div>
                {rec.earlyLeave && <p className="text-[11px] font-semibold text-orange-600">Early leave: {rec.earlyReason}</p>}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* MONTH */}
      <div className={`${card} p-5 sm:p-6 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2"><CalendarDays className="w-4 h-4 text-blue-600" /> My attendance · {monthLabel(month)}</h2>
          <input type="month" value={month} max={istKey().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} className={input} />
        </div>
        {data?.summary && (
          <div className="flex flex-wrap gap-2 text-[11px] font-black">
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">Present {data.summary.present}</span>
            <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200">Late {data.summary.late}</span>
            <span className="px-2.5 py-1 rounded-full bg-orange-50 text-orange-700 border border-orange-200">Half day {data.summary.half_day}</span>
            <span className="px-2.5 py-1 rounded-full bg-sky-50 text-sky-700 border border-sky-200">Leave {data.summary.leave}</span>
            <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200">Absent {data.summary.absent}</span>
            <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200">Worked {dur(data.summary.workedMinutes)}</span>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[560px]">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-100">
                <th className="py-2 px-2 font-black">Date</th><th className="py-2 px-2 font-black">Status</th>
                <th className="py-2 px-2 font-black">Check in</th><th className="py-2 px-2 font-black">Check out</th>
                <th className="py-2 px-2 font-black">Worked</th><th className="py-2 px-2 font-black">Note</th>
              </tr>
            </thead>
            <tbody>
              {[...(data?.days || [])].reverse().map((d) => (
                <tr key={d.day} className="border-b border-slate-50 last:border-0">
                  <td className="py-2 px-2 font-bold text-slate-700 whitespace-nowrap">{new Date(`${d.day}T12:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: IST })}</td>
                  <td className="py-2 px-2"><Badge status={d.status} extra={d.lateMinutes ? ` · ${d.lateMinutes}m` : ''} /></td>
                  <td className="py-2 px-2 font-semibold">{tm(d.checkInAt)}</td>
                  <td className="py-2 px-2 font-semibold">{tm(d.checkOutAt)}{d.autoCheckout && <span className="ml-1 text-[10px] text-amber-600 font-bold">(auto)</span>}</td>
                  <td className="py-2 px-2 font-semibold">{dur(d.workedMinutes)}</td>
                  <td className="py-2 px-2 text-slate-500 font-medium">{d.offReason || d.note || (d.earlyLeave ? `Early: ${d.earlyReason}` : '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {askReason && createPortal(
        <div className="fixed inset-0 z-[99998] flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">Leaving before {t12(cfg?.checkOutAt)}?</h3>
              <button onClick={() => setAskReason(false)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-xs font-semibold text-slate-500">Write the reason. It will be shown to the Master Admin as an early leave.</p>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={300} autoFocus
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium outline-none focus:border-blue-400" placeholder="e.g. Doctor appointment" />
            <div className="flex justify-end gap-2">
              <button onClick={() => setAskReason(false)} className={`${btn} bg-slate-100 text-slate-700 border border-slate-200`}>Cancel</button>
              <button onClick={() => doCheckOut(reason)} disabled={busy || reason.trim().length < 3} className={`${btn} bg-rose-600 hover:bg-rose-700 text-white`}><LogOut className="w-4 h-4" /> Check out</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// EDIT MODAL (managers)
// ---------------------------------------------------------------------------
function EditModal({ row, day, onClose, onSaved }) {
  const [mode, setMode] = useState(['leave', 'absent', 'holiday'].includes(row.status) ? row.status : 'present');
  const [checkIn, setCheckIn] = useState(hhmmOf(row.checkInAt) || '10:00');
  const [checkOut, setCheckOut] = useState(hhmmOf(row.checkOutAt) || '');
  const [note, setNote] = useState(row.note || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async (status) => {
    setBusy(true); setErr('');
    try {
      const body = status === 'present' ? { status: 'present', checkIn, checkOut, note } : { status, note };
      await staffAttendanceModel.correct(row.adminId || row.id, day, body);
      onSaved(); onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return createPortal(
    <div className="fixed inset-0 z-[99998] flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-slate-900">{row.name}</h3>
            <p className="text-xs font-semibold text-slate-500">{dayLong(day)}</p>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-5 h-5" /></button>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {['present', 'leave', 'absent', 'holiday'].map((s) => (
            <button key={s} onClick={() => setMode(s)} className={`px-2 py-2 rounded-xl border text-[11px] font-black cursor-pointer ${mode === s ? STATUS[s].cls + ' ring-2 ring-blue-300' : 'bg-white text-slate-600 border-slate-200'}`}>{STATUS[s].label}</button>
          ))}
        </div>
        {mode === 'present' && (
          <div className="grid grid-cols-2 gap-3">
            <label className="text-[11px] font-bold text-slate-500 space-y-1"><span className="block">Check in</span><input type="time" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} className={`${input} w-full`} /></label>
            <label className="text-[11px] font-bold text-slate-500 space-y-1"><span className="block">Check out</span><input type="time" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} className={`${input} w-full`} /></label>
            <p className="col-span-2 text-[10px] font-semibold text-slate-400">Late / half day is worked out from these times.</p>
          </div>
        )}
        <label className="block text-[11px] font-bold text-slate-500 space-y-1">
          <span className="block">Note (reason)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className={`${input} w-full`} placeholder={mode === 'leave' ? 'e.g. Sick leave' : 'Optional'} />
        </label>
        {err && <p className="text-xs font-bold text-rose-600">{err}</p>}
        <div className="flex items-center justify-between gap-2">
          <button onClick={() => save('clear')} disabled={busy} className={`${btn} bg-white text-slate-500 border border-slate-200 hover:text-rose-600`}><Trash2 className="w-3.5 h-3.5" /> Clear</button>
          <div className="flex gap-2">
            <button onClick={onClose} className={`${btn} bg-slate-100 text-slate-700 border border-slate-200`}>Cancel</button>
            <button onClick={() => save(mode)} disabled={busy} className={`${btn} bg-blue-600 hover:bg-blue-700 text-white`}><Save className="w-3.5 h-3.5" /> Save</button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ---------------------------------------------------------------------------
// TODAY BOARD (managers)
// ---------------------------------------------------------------------------
function DayBoard() {
  const [date, setDate] = useState(istKey());
  const [data, setData] = useState(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('');
  const [edit, setEdit] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await staffAttendanceModel.day(date)); } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, [date]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => realtimeAdminService.subscribe('staff_attendance_updated', () => load()), [load]);
  useEffect(() => { const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);

  const c = data?.counts || {};
  const rows = useMemo(() => (data?.data || []).filter((r) => {
    if (filter === 'in') { if (!(r.checkInAt && !r.checkOutAt)) return false; }
    else if (filter && r.status !== filter) return false;
    const s = q.trim().toLowerCase();
    return !s || [r.name, r.roleName, r.email].some((v) => String(v || '').toLowerCase().includes(s));
  }), [data, q, filter]);

  const tiles = [
    { k: '', label: 'Total staff', v: c.total || 0, icon: Users, cls: 'text-slate-700 bg-slate-100' },
    { k: 'present', label: 'On time', v: c.present || 0, icon: CheckCircle2, cls: 'text-emerald-600 bg-emerald-50' },
    { k: 'late', label: 'Late', v: c.late || 0, icon: Timer, cls: 'text-amber-600 bg-amber-50' },
    { k: 'absent', label: 'Absent', v: c.absent || 0, icon: UserX, cls: 'text-rose-600 bg-rose-50' },
    { k: 'leave', label: 'On leave', v: c.leave || 0, icon: Coffee, cls: 'text-sky-600 bg-sky-50' },
    { k: 'in', label: 'In office now', v: c.in || 0, icon: LogIn, cls: 'text-indigo-600 bg-indigo-50' }
  ];

  return (
    <div className="space-y-4">
      <div className={`${card} p-5 flex flex-wrap items-center justify-between gap-3`}>
        <div>
          <h2 className="text-lg font-black text-slate-900">{dayLong(date)}</h2>
          <p className="text-xs font-semibold text-slate-500">
            {data?.off ? `${data.off} · office off` : `Office time ${data?.config?.label || ''} · late after ${t12(data?.config?.lateAfter)}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="date" value={date} max={istKey()} onChange={(e) => e.target.value && setDate(e.target.value)} className={input} />
          {date !== istKey() && <button onClick={() => setDate(istKey())} className={`${btn} bg-slate-100 text-slate-700 border border-slate-200`}>Today</button>}
          <button onClick={load} className={`${btn} bg-slate-100 text-slate-700 border border-slate-200`}><RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh</button>
        </div>
      </div>

      {error && <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold rounded-2xl p-3">{error}</div>}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {tiles.map((t) => (
          <button key={t.label} onClick={() => setFilter(filter === t.k ? '' : t.k)}
            className={`text-left bg-white rounded-2xl border p-3.5 flex items-center gap-3 cursor-pointer transition-all ${filter === t.k && t.k ? 'border-blue-400 ring-2 ring-blue-100' : 'border-slate-200/80 hover:border-slate-300'}`}>
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${t.cls}`}><t.icon className="w-4 h-4" /></div>
            <div><p className="text-lg font-black text-slate-900 leading-none">{t.v}</p><p className="text-[11px] font-bold text-slate-500 mt-1">{t.label}</p></div>
          </button>
        ))}
      </div>

      <div className={`${card} p-4`}>
        <div className="flex items-center justify-between gap-3 mb-3">
          <h3 className="text-sm font-black text-slate-900">Staff {filter ? `· ${tiles.find((t) => t.k === filter)?.label}` : ''}</h3>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search staff..." className={`${input} pl-8 w-48`} />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[760px]">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-100">
                <th className="py-2 px-2 font-black">Staff</th><th className="py-2 px-2 font-black">Role</th>
                <th className="py-2 px-2 font-black">Status</th><th className="py-2 px-2 font-black">Check in</th>
                <th className="py-2 px-2 font-black">Check out</th><th className="py-2 px-2 font-black">Worked</th>
                <th className="py-2 px-2 font-black">Note</th>{data?.canCorrect && <th className="py-2 px-2" />}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const workedLive = r.checkInAt && !r.checkOutAt && date === istKey() ? Math.round((Date.now() - new Date(r.checkInAt)) / 60000) : r.workedMinutes;
                return (
                  <tr key={r.adminId} className="border-b border-slate-50 last:border-0 hover:bg-slate-50/60">
                    <td className="py-2.5 px-2"><div className="font-bold text-slate-900">{r.name}</div><div className="text-[10px] text-slate-400">{r.email}</div></td>
                    <td className="py-2.5 px-2 font-semibold text-slate-600">{r.roleName}</td>
                    <td className="py-2.5 px-2"><Badge status={r.status} extra={r.lateMinutes ? ` · ${r.lateMinutes}m` : ''} /></td>
                    <td className="py-2.5 px-2 font-bold text-slate-800">{tm(r.checkInAt)}</td>
                    <td className="py-2.5 px-2 font-bold text-slate-800">
                      {r.checkInAt && !r.checkOutAt ? <span className="text-indigo-600">In office</span> : tm(r.checkOutAt)}
                      {r.autoCheckout && <span className="ml-1 text-[10px] text-amber-600 font-bold" title="Forgot to check out; closed at office end">(auto)</span>}
                    </td>
                    <td className="py-2.5 px-2 font-semibold">{dur(workedLive)}</td>
                    <td className="py-2.5 px-2 text-slate-500 font-medium max-w-[220px]">
                      {r.earlyLeave ? <span className="text-orange-600 font-bold">Early leave: {r.earlyReason}</span> : null}
                      {r.note ? <div>{r.note}</div> : null}
                      {r.source === 'admin' && r.editedByName ? <div className="text-[10px] text-slate-400">by {r.editedByName}</div> : null}
                    </td>
                    {data?.canCorrect && (
                      <td className="py-2.5 px-2 text-right">
                        <button onClick={() => setEdit(r)} className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 cursor-pointer" title="Mark leave / correct"><Pencil className="w-3.5 h-3.5" /></button>
                      </td>
                    )}
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={8} className="py-8 text-center text-slate-400 font-semibold">{loading ? 'Loading…' : 'No staff here.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {edit && <EditModal row={edit} day={date} onClose={() => setEdit(null)} onSaved={load} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// MONTH SHEET (managers)
// ---------------------------------------------------------------------------
function MonthSheet() {
  const [month, setMonth] = useState(istKey().slice(0, 7));
  const [data, setData] = useState(null);
  const [edit, setEdit] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try { setData(await staffAttendanceModel.month(month)); } catch (e) { setError(e.message); }
  }, [month]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => realtimeAdminService.subscribe('staff_attendance_updated', () => load()), [load]);

  const exportCsv = () => {
    if (!data) return;
    const esc = (v) => { const s = String(v ?? ''); return /^[=+\-@]/.test(s) ? `'${s}` : s; };
    const head = ['Staff', 'Role', ...data.days.map((d) => d.day.slice(8)), 'Present', 'Late', 'Half day', 'Leave', 'Absent', 'Hours'];
    const lines = [head, ...data.data.map((r) => [r.name, r.roleName, ...r.cells.map((c) => (STATUS[c.status]?.short || '')), r.summary.present, r.summary.late, r.summary.half_day, r.summary.leave, r.summary.absent, (r.summary.workedMinutes / 60).toFixed(1)])];
    const csv = lines.map((l) => l.map((v) => `"${esc(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }));
    a.download = `staff-attendance-${month}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-4">
      <div className={`${card} p-5 flex flex-wrap items-center justify-between gap-3`}>
        <div>
          <h2 className="text-lg font-black text-slate-900">{monthLabel(month)}</h2>
          <p className="text-xs font-semibold text-slate-500">Click a box to mark leave or correct it.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="month" value={month} max={istKey().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} className={input} />
          <button onClick={exportCsv} className={`${btn} bg-slate-100 text-slate-700 border border-slate-200`}><Download className="w-3.5 h-3.5" /> Excel (CSV)</button>
        </div>
      </div>
      {error && <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold rounded-2xl p-3">{error}</div>}

      <div className="flex flex-wrap gap-2 text-[10px] font-black">
        {['present', 'late', 'half_day', 'leave', 'absent', 'holiday', 'off'].map((s) => (
          <span key={s} className="inline-flex items-center gap-1"><span className={`w-5 h-5 rounded-md flex items-center justify-center ${STATUS[s].cell}`}>{STATUS[s].short}</span>{STATUS[s].label}</span>
        ))}
      </div>

      <div className={`${card} p-3 overflow-x-auto`}>
        <table className="text-[10px] border-separate" style={{ borderSpacing: 3 }}>
          <thead>
            <tr>
              <th className="sticky left-0 bg-white z-10 text-left px-2 font-black text-slate-500 min-w-[150px]">Staff</th>
              {(data?.days || []).map((d) => (
                <th key={d.day} className={`w-7 text-center font-black ${d.off ? 'text-slate-300' : 'text-slate-500'}`}>
                  <div>{Number(d.day.slice(8))}</div><div className="font-semibold">{WEEKDAYS[d.weekday][0]}</div>
                </th>
              ))}
              <th className="px-2 font-black text-emerald-700">P</th><th className="px-2 font-black text-amber-600">L</th>
              <th className="px-2 font-black text-orange-600">H</th><th className="px-2 font-black text-sky-600">LV</th>
              <th className="px-2 font-black text-rose-600">A</th><th className="px-2 font-black text-slate-600">Hours</th>
            </tr>
          </thead>
          <tbody>
            {(data?.data || []).map((r) => (
              <tr key={r.id}>
                <td className="sticky left-0 bg-white z-10 px-2 py-1"><div className="text-xs font-bold text-slate-900 whitespace-nowrap">{r.name}</div><div className="text-[10px] text-slate-400">{r.roleName}</div></td>
                {r.cells.map((c) => {
                  const s = STATUS[c.status];
                  const clickable = data.canCorrect && c.status !== '' && c.day <= data.today;
                  return (
                    <td key={c.day} className="p-0">
                      <button disabled={!clickable}
                        onClick={() => setEdit({ row: { adminId: r.id, name: r.name, status: c.status, checkInAt: c.checkInAt, checkOutAt: c.checkOutAt, note: c.note }, day: c.day })}
                        title={s ? `${c.day} · ${s.label}${c.checkInAt ? ` · ${tm(c.checkInAt)}–${tm(c.checkOutAt)}` : ''}${c.note ? ` · ${c.note}` : ''}${c.offReason ? ` · ${c.offReason}` : ''}` : ''}
                        className={`w-7 h-7 rounded-md font-black flex items-center justify-center ${s ? s.cell : 'bg-transparent'} ${clickable ? 'cursor-pointer hover:ring-2 hover:ring-blue-300' : 'cursor-default'}`}>
                        {s ? s.short : ''}
                      </button>
                    </td>
                  );
                })}
                <td className="px-2 text-center text-xs font-black text-emerald-700">{r.summary.present}</td>
                <td className="px-2 text-center text-xs font-black text-amber-600">{r.summary.late}</td>
                <td className="px-2 text-center text-xs font-black text-orange-600">{r.summary.half_day}</td>
                <td className="px-2 text-center text-xs font-black text-sky-600">{r.summary.leave}</td>
                <td className="px-2 text-center text-xs font-black text-rose-600">{r.summary.absent}</td>
                <td className="px-2 text-center text-xs font-black text-slate-700">{(r.summary.workedMinutes / 60).toFixed(1)}</td>
              </tr>
            ))}
            {data && !data.data.length && <tr><td colSpan={40} className="py-6 text-center text-slate-400 font-semibold text-xs">No staff yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {edit && <EditModal row={edit.row} day={edit.day} onClose={() => setEdit(null)} onSaved={load} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// OFFICE TIMINGS (owner)
// ---------------------------------------------------------------------------
function OfficeTimings() {
  const [cfg, setCfg] = useState(null);
  const [canEdit, setCanEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const [hDay, setHDay] = useState('');
  const [hTitle, setHTitle] = useState('');
  useEffect(() => {
    staffAttendanceModel.config().then((r) => { setCfg({ ...r.data, halfDayHours: r.data.halfDayMinutes / 60 }); setCanEdit(r.canEdit); }).catch((e) => setToast({ ok: false, text: e.message }));
  }, []);
  if (!cfg) return <div className={`${card} p-6 text-xs font-semibold text-slate-400`}>Loading…</div>;
  const set = (k, v) => setCfg((c) => ({ ...c, [k]: v }));
  const save = async () => {
    setBusy(true);
    try {
      const r = await staffAttendanceModel.saveConfig({
        checkInFrom: cfg.checkInFrom, checkOutAt: cfg.checkOutAt, graceMinutes: Number(cfg.graceMinutes),
        halfDayMinutes: Math.round(Number(cfg.halfDayHours) * 60), weeklyOff: cfg.weeklyOff, holidays: cfg.holidays
      });
      setCfg({ ...r.data, halfDayHours: r.data.halfDayMinutes / 60 });
      setToast({ ok: true, text: r.message });
    } catch (e) { setToast({ ok: false, text: e.message }); } finally { setBusy(false); }
  };
  return (
    <div className={`${card} p-5 sm:p-6 space-y-5 max-w-3xl`}>
      <Toast msg={toast} onClose={() => setToast(null)} />
      <div>
        <h2 className="text-lg font-black text-slate-900 flex items-center gap-2"><Settings2 className="w-5 h-5 text-blue-600" /> Office timings</h2>
        <p className="text-xs font-semibold text-slate-500">{canEdit ? 'Applies to every staff member.' : 'Only the Master Admin can change these.'}</p>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <label className="text-[11px] font-bold text-slate-500 space-y-1"><span className="block">Check-in opens</span><input type="time" disabled={!canEdit} value={cfg.checkInFrom} onChange={(e) => set('checkInFrom', e.target.value)} className={`${input} w-full`} /></label>
        <label className="text-[11px] font-bold text-slate-500 space-y-1"><span className="block">Late after (minutes)</span><input type="number" min="0" max="180" disabled={!canEdit} value={cfg.graceMinutes} onChange={(e) => set('graceMinutes', e.target.value)} className={`${input} w-full`} /></label>
        <label className="text-[11px] font-bold text-slate-500 space-y-1"><span className="block">Check-out / logout time</span><input type="time" disabled={!canEdit} value={cfg.checkOutAt} onChange={(e) => set('checkOutAt', e.target.value)} className={`${input} w-full`} /></label>
        <label className="text-[11px] font-bold text-slate-500 space-y-1"><span className="block">Half day if less than (hours)</span><input type="number" min="0" max="12" step="0.5" disabled={!canEdit} value={cfg.halfDayHours} onChange={(e) => set('halfDayHours', e.target.value)} className={`${input} w-full`} /></label>
      </div>
      <div className="space-y-2">
        <p className="text-[11px] font-bold text-slate-500">Weekly off</p>
        <div className="flex flex-wrap gap-1.5">
          {WEEKDAYS.map((w, i) => {
            const on = (cfg.weeklyOff || []).includes(i);
            return (
              <button key={w} disabled={!canEdit} onClick={() => set('weeklyOff', on ? cfg.weeklyOff.filter((x) => x !== i) : [...cfg.weeklyOff, i])}
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer disabled:cursor-default ${on ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200'}`}>{w}</button>
            );
          })}
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-[11px] font-bold text-slate-500">Holidays</p>
        <div className="flex flex-wrap gap-1.5">
          {(cfg.holidays || []).slice().sort((a, b) => a.day.localeCompare(b.day)).map((h) => (
            <span key={h.day} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-violet-50 border border-violet-200 text-[11px] font-bold text-violet-700">
              {new Date(`${h.day}T12:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: IST })} · {h.title}
              {canEdit && <button onClick={() => set('holidays', cfg.holidays.filter((x) => x.day !== h.day))} className="cursor-pointer hover:text-rose-600"><X className="w-3 h-3" /></button>}
            </span>
          ))}
          {!(cfg.holidays || []).length && <span className="text-[11px] font-semibold text-slate-400">No holidays added.</span>}
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <input type="date" value={hDay} onChange={(e) => setHDay(e.target.value)} className={input} />
            <input value={hTitle} onChange={(e) => setHTitle(e.target.value)} placeholder="e.g. Diwali" maxLength={60} className={input} />
            <button disabled={!hDay} onClick={() => { set('holidays', [...(cfg.holidays || []).filter((x) => x.day !== hDay), { day: hDay, title: hTitle || 'Holiday' }]); setHDay(''); setHTitle(''); }}
              className={`${btn} bg-slate-100 text-slate-700 border border-slate-200`}><Plus className="w-3.5 h-3.5" /> Add holiday</button>
          </div>
        )}
      </div>
      {canEdit && (
        <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <p className="text-[10px] font-semibold text-slate-400">{cfg.updatedByName ? `Last changed by ${cfg.updatedByName}` : ''}</p>
          <button onClick={save} disabled={busy} className={`${btn} bg-blue-600 hover:bg-blue-700 text-white`}><Save className="w-3.5 h-3.5" /> {busy ? 'Saving…' : 'Save timings'}</button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// PAGE
// ---------------------------------------------------------------------------
export function StaffAttendanceView() {
  const { can, user } = useAuth();
  const isOwner = Boolean(user?.access?.isOwner);
  const seesAll = isOwner || can('staff', 'view');
  const tabs = seesAll
    ? [{ k: 'today', l: 'Today' }, { k: 'month', l: 'Month sheet' }, ...(isOwner ? [] : [{ k: 'mine', l: 'My attendance' }]), { k: 'timings', l: 'Office timings' }]
    : [];
  const [tab, setTab] = useState(seesAll ? 'today' : 'mine');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2"><Clock className="w-5 h-5 text-blue-600" /> {seesAll ? 'Staff Attendance' : 'My Attendance'}</h1>
          <p className="text-xs font-semibold text-slate-500">{seesAll ? 'Daily check-in / check-out of every staff member' : 'Check in when you reach office, check out when you leave'}</p>
        </div>
        {tabs.length > 0 && (
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-2xl border border-slate-200/80">
            {tabs.map((t) => (
              <button key={t.k} onClick={() => setTab(t.k)} className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${tab === t.k ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>{t.l}</button>
            ))}
          </div>
        )}
      </div>
      {tab === 'today' && <DayBoard />}
      {tab === 'month' && <MonthSheet />}
      {tab === 'mine' && <MyAttendance />}
      {tab === 'timings' && <OfficeTimings />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// REMINDER BAR (shown on every page for staff who must check in / out)
// ---------------------------------------------------------------------------
export function StaffAttendanceReminder({ onOpen }) {
  const { user } = useAuth();
  const [d, setD] = useState(null);
  const [popup, setPopup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const now = useNow(30000);
  const load = useCallback(() => staffAttendanceModel.me().then((x) => { setD(x); return x; }).catch(() => null), []);

  useEffect(() => {
    if (!user || user?.access?.isOwner) return undefined;
    load().then((x) => {
      // Right after login: ask once per day per login to mark attendance
      if (!x || x.isOwner || x.todayOff || !x.canCheckIn || x.today_record?.checkInAt) return;
      const key = `cg_att_prompt_${user.email}_${x.today}`;
      try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch { /* storage blocked: still show */ }
      setPopup(true);
    });
    const t = setInterval(load, 5 * 60 * 1000);
    const off = realtimeAdminService.subscribe('staff_attendance_updated', load);
    return () => { clearInterval(t); off?.(); };
  }, [user, load]);

  const checkInNow = async () => {
    setBusy(true);
    try {
      const r = await staffAttendanceModel.checkIn();
      setToast({ ok: true, text: r.message });
      setPopup(false);
      await load();
    } catch (e) {
      setToast({ ok: false, text: e.message });
    } finally { setBusy(false); }
  };

  if (!d || d.isOwner || d.todayOff) return <Toast msg={toast} onClose={() => setToast(null)} />;
  const rec = d.today_record;
  const toMin = (h) => { const [a, b] = String(h || '0:0').split(':').map(Number); return a * 60 + b; };
  const needIn = d.canCheckIn && !rec?.checkInAt;
  const needOut = rec?.checkInAt && !rec.checkOutAt && d.nowMinutes >= toMin(d.config.checkOutAt);

  return (
    <>
      <Toast msg={toast} onClose={() => setToast(null)} />
      {(needIn || needOut) && (
        <div className={`mb-3 rounded-2xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-bold ${needOut ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
          <span className="flex items-center gap-2"><Clock className="w-4 h-4" />
            {needOut ? `Office time is over (${t12(d.config.checkOutAt)}). Please check out.` : 'You have not marked your attendance today.'}
          </span>
          {needOut ? (
            <button onClick={onOpen} className={`${btn} py-1.5 bg-rose-600 hover:bg-rose-700 text-white`}><LogOut className="w-3.5 h-3.5" /> Check out</button>
          ) : (
            <button onClick={checkInNow} disabled={busy} className={`${btn} py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white`}><LogIn className="w-3.5 h-3.5" /> {busy ? 'Please wait…' : 'Check in now'}</button>
          )}
        </div>
      )}

      {popup && needIn && createPortal(
        <div className="fixed inset-0 z-[99997] flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl p-7 max-w-sm w-full text-center shadow-2xl space-y-4">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto"><Clock className="w-8 h-8" /></div>
            <div>
              <h3 className="text-lg font-black text-slate-900">Good {toMin(new Date(now.getTime() + 5.5 * 3600e3).toISOString().slice(11, 16)) < 720 ? 'morning' : 'day'}, {(user?.name || '').split(' ')[0] || 'there'}!</h3>
              <p className="text-xs font-semibold text-slate-500 mt-1">Mark your attendance for today.</p>
            </div>
            <p className="text-3xl font-black text-slate-900 tabular-nums">{now.toLocaleTimeString('en-IN', { timeZone: IST, hour: '2-digit', minute: '2-digit' })}</p>
            <p className="text-[11px] font-bold text-slate-500">Office time {d.config.label} · late after {t12(d.config.lateAfter)}</p>
            <button onClick={checkInNow} disabled={busy} className={`${btn} w-full py-3.5 text-sm bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-md`}>
              <LogIn className="w-5 h-5" /> {busy ? 'Please wait…' : 'Check in now'}
            </button>
            <button onClick={() => setPopup(false)} className="text-xs font-bold text-slate-400 hover:text-slate-600 cursor-pointer">Later</button>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
