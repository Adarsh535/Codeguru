/**
 * ============================================================================
 * VIEWS: ATTENDANCE (AttendanceViews.jsx)
 * ============================================================================
 * Portal plan section 5. Three tabs:
 *   Mark      → batch + date → Present / Absent / Late / Leave per student
 *   Report    → date range → % per student (red below 75%)
 *   Audit     → student self-punches waiting for approve / query / reject
 * Colours follow the StudentAttendance design (indigo, green present,
 * red absent/query, amber pending). The backend enforces every rule; this
 * screen only hides what the logged-in staff member cannot do.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck, CheckCheck, Save, RefreshCw, BarChart3, ShieldQuestion, Check, X, HelpCircle, Users, MapPin, Plane
} from 'lucide-react';
import { attendanceModel, istToday, shiftDate } from '../models/attendanceModel';
import { useAuth } from '../context/AuthContext';
import { realtimeAdminService } from '../services/realtimeAdminService';

const MIN_PCT = 75;
const STATUS = [
  { key: 'present', label: 'Present', short: 'P', on: 'bg-emerald-600 text-white border-emerald-600', off: 'text-emerald-700 border-emerald-200 hover:bg-emerald-50' },
  { key: 'absent', label: 'Absent', short: 'A', on: 'bg-rose-600 text-white border-rose-600', off: 'text-rose-700 border-rose-200 hover:bg-rose-50' },
  { key: 'late', label: 'Late', short: 'L', on: 'bg-amber-500 text-white border-amber-500', off: 'text-amber-700 border-amber-200 hover:bg-amber-50' },
  { key: 'leave', label: 'Leave', short: 'Lv', on: 'bg-indigo-600 text-white border-indigo-600', off: 'text-indigo-700 border-indigo-200 hover:bg-indigo-50' }
];
const AUDIT_BADGE = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  query: 'bg-rose-50 text-rose-700 border-rose-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-slate-100 text-slate-600 border-slate-200'
};

const inputCls = 'mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:border-indigo-500';
const btnPrimary = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer';
const btnGhost = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold disabled:opacity-50 cursor-pointer';
const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs';

const fmtDay = (key) => (key ? new Date(`${key}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const fmtTime = (d) => (d ? new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '');

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-[11px] font-bold text-slate-500">{label}</span>
      {children}
    </label>
  );
}

function Notice({ msg }) {
  if (!msg?.text) return null;
  const ok = msg.type !== 'error';
  return (
    <div className={`px-3 py-2 rounded-xl text-xs font-bold ${ok ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-rose-50 text-rose-700 border border-rose-100'}`}>
      {msg.text}
    </div>
  );
}

function Empty({ icon: Icon = Users, text }) {
  return (
    <div className="py-12 flex flex-col items-center gap-2 text-slate-400">
      <Icon className="w-8 h-8" />
      <span className="text-xs font-bold">{text}</span>
    </div>
  );
}

function Loading() {
  return <div className="py-10 text-center text-xs font-bold text-slate-400">Loading…</div>;
}

function BatchPicker({ batches, value, onChange }) {
  return (
    <Field label="Batch">
      <select className={inputCls} value={value} onChange={(e) => onChange(e.target.value)}>
        {!batches.length && <option value="">No batches</option>}
        {batches.map((b) => (
          <option key={b.id} value={b.id}>
            {b.code} · {b.name} ({b.studentCount}){b.status !== 'running' ? ` · ${b.status}` : ''}
          </option>
        ))}
      </select>
    </Field>
  );
}

const pctClass = (p) => (p === null || p === undefined ? 'text-slate-400' : p < MIN_PCT ? 'text-rose-600' : 'text-emerald-700');

// ---------------------------------------------------------------------------
// MARK
// ---------------------------------------------------------------------------
function MarkTab({ batches, batchId, setBatchId }) {
  const { can } = useAuth();
  const canAdd = can('attendance', 'add');
  const [date, setDate] = useState(istToday());
  const [sheet, setSheet] = useState(null);
  const [marks, setMarks] = useState({}); // studentRef → { status, note }
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    if (!batchId || !date) { setSheet(null); return; }
    setLoading(true);
    setMsg(null);
    try {
      const res = await attendanceModel.sheet(batchId, date);
      setSheet(res);
      const next = {};
      for (const s of res.data || []) {
        // approved leave fills in 'leave' when nothing is marked yet
        next[s.studentRef] = { status: s.record?.status || (s.leave ? 'leave' : ''), note: s.record?.note || (s.leave && !s.record ? 'Leave approved' : '') };
      }
      setMarks(next);
    } catch (e) {
      setSheet(null);
      setMsg({ type: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, [batchId, date]);

  useEffect(() => { load(); }, [load]);

  const rows = sheet?.data || [];
  const counts = useMemo(() => {
    const c = { present: 0, absent: 0, late: 0, leave: 0, unmarked: 0 };
    for (const s of rows) {
      const st = marks[s.studentRef]?.status;
      if (st) c[st] += 1; else c.unmarked += 1;
    }
    return c;
  }, [rows, marks]);

  const setMark = (ref, patch) => setMarks((m) => ({ ...m, [ref]: { ...(m[ref] || {}), ...patch } }));
  const markAllPresent = () => setMarks((m) => {
    const next = { ...m };
    for (const s of rows) next[s.studentRef] = { ...(next[s.studentRef] || {}), status: s.leave && !s.record ? 'leave' : 'present' };
    return next;
  });

  const save = async () => {
    const entries = rows
      .filter((s) => marks[s.studentRef]?.status)
      .map((s) => ({ studentRef: s.studentRef, status: marks[s.studentRef].status, note: marks[s.studentRef].note || '' }));
    if (!entries.length) { setMsg({ type: 'error', text: 'Mark at least one student first.' }); return; }
    setSaving(true);
    setMsg(null);
    try {
      const res = await attendanceModel.saveSheet(batchId, date, entries);
      setMsg({ type: 'ok', text: res.message });
      await load();
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const isFuture = date > istToday();

  return (
    <div className="space-y-4">
      <div className={`${card} p-4 grid grid-cols-1 md:grid-cols-[2fr_1fr_auto] gap-3 items-end`}>
        <BatchPicker batches={batches} value={batchId} onChange={setBatchId} />
        <Field label="Date">
          <input type="date" className={inputCls} value={date} max={istToday()} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <button className={btnGhost} onClick={load} disabled={loading}><RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />Reload</button>
      </div>

      <Notice msg={msg} />

      {sheet && (
        <div className="flex flex-wrap gap-2 text-[11px] font-bold">
          <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100">Present {counts.present}</span>
          <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-100">Late {counts.late}</span>
          <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-100">Absent {counts.absent}</span>
          <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100">Leave {counts.leave}</span>
          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-500 border border-slate-200">Not marked {counts.unmarked}</span>
          <span className="ml-auto text-slate-500 self-center">{fmtDay(sheet.date)}</span>
        </div>
      )}

      <div className={`${card} overflow-hidden`}>
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-xs font-black text-slate-800 dark:text-white flex items-center gap-2">
            <CalendarCheck className="w-4 h-4 text-indigo-600" />
            {sheet ? `${sheet.batch.code} · ${sheet.batch.courseName}` : 'Attendance sheet'}
          </h3>
          {canAdd && rows.length > 0 && !isFuture && (
            <div className="flex gap-2">
              <button className={btnGhost} onClick={markAllPresent}><CheckCheck className="w-3.5 h-3.5" />Mark all present</button>
              <button className={btnPrimary} onClick={save} disabled={saving}><Save className="w-3.5 h-3.5" />{saving ? 'Saving…' : 'Save'}</button>
            </div>
          )}
        </div>
        {isFuture && <div className="px-4 py-2 text-[11px] font-bold text-amber-800 bg-amber-50">Attendance cannot be marked for a future date.</div>}
        {loading ? <Loading /> : !batches.length ? (
          <Empty icon={Users} text="No batches in your branch yet." />
        ) : !rows.length ? (
          <Empty icon={Users} text="No students in this batch." />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map((s, i) => {
              const m = marks[s.studentRef] || {};
              const rec = s.record;
              return (
                <div key={s.studentRef} className="px-4 py-3 grid grid-cols-1 lg:grid-cols-[minmax(0,1.4fr)_auto_minmax(0,1fr)] gap-3 items-center">
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-800 dark:text-white truncate">{i + 1}. {s.name}</div>
                    <div className="text-[10px] font-bold text-slate-400 flex flex-wrap items-center gap-2">
                      <span>{s.studentId || '—'}</span>
                      {s.leave && <span className="px-1.5 py-0.5 rounded border bg-amber-50 border-amber-200 text-amber-800" title={s.leave.reason}>On approved leave {s.leave.from}{s.leave.to !== s.leave.from ? ` → ${s.leave.to}` : ''}</span>}
                      {rec?.source === 'student' && (
                        <span className={`px-1.5 py-0.5 rounded border ${AUDIT_BADGE[rec.auditStatus] || ''}`}>
                          <MapPin className="inline w-3 h-3 -mt-0.5" /> self-punch {fmtTime(rec.punchInAt)} · {rec.auditStatus}
                        </span>
                      )}
                      {rec?.source === 'staff' && rec.markedByName && <span>marked by {rec.markedByName}</span>}
                    </div>
                  </div>
                  <div className="flex gap-1.5" role="radiogroup" aria-label={`Attendance for ${s.name}`}>
                    {STATUS.map((st) => (
                      <button
                        key={st.key}
                        type="button"
                        role="radio"
                        aria-checked={m.status === st.key}
                        disabled={!canAdd || isFuture}
                        onClick={() => setMark(s.studentRef, { status: st.key })}
                        title={st.label}
                        className={`min-w-[64px] px-2.5 py-1.5 rounded-lg border text-[11px] font-black transition-colors disabled:cursor-not-allowed ${m.status === st.key ? st.on : `bg-white dark:bg-slate-900 ${st.off}`}`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                  <input
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold focus:outline-none focus:border-indigo-500 disabled:bg-slate-50"
                    placeholder="Note (optional)"
                    maxLength={200}
                    value={m.note || ''}
                    disabled={!canAdd || isFuture}
                    onChange={(e) => setMark(s.studentRef, { note: e.target.value })}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// REPORT
// ---------------------------------------------------------------------------
function ReportTab({ batches, batchId, setBatchId }) {
  const [to, setTo] = useState(istToday());
  const [from, setFrom] = useState(shiftDate(istToday(), -29));
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    if (!batchId) { setReport(null); return; }
    setLoading(true);
    setMsg(null);
    try {
      setReport(await attendanceModel.report(batchId, from, to));
    } catch (e) {
      setReport(null);
      setMsg({ type: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, [batchId, from, to]);

  useEffect(() => { load(); }, [load]);

  const rows = report?.data || [];
  const below = rows.filter((r) => r.percent !== null && r.percent < MIN_PCT).length;

  return (
    <div className="space-y-4">
      <div className={`${card} p-4 grid grid-cols-1 md:grid-cols-[2fr_1fr_1fr_auto] gap-3 items-end`}>
        <BatchPicker batches={batches} value={batchId} onChange={setBatchId} />
        <Field label="From"><input type="date" className={inputCls} value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="To"><input type="date" className={inputCls} value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
        <button className={btnGhost} onClick={load} disabled={loading}><RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />Refresh</button>
      </div>
      <Notice msg={msg} />
      {report && (
        <div className="flex flex-wrap gap-2 text-[11px] font-bold">
          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200">Class days {report.classDays}</span>
          <span className={`px-2.5 py-1 rounded-full border ${below ? 'bg-rose-50 text-rose-700 border-rose-100' : 'bg-emerald-50 text-emerald-700 border-emerald-100'}`}>
            Below {MIN_PCT}%: {below}
          </span>
          <span className="text-slate-400 self-center">% = (present + late) ÷ (present + late + absent); leave not counted</span>
        </div>
      )}
      <div className={`${card} overflow-x-auto`}>
        {loading ? <Loading /> : !rows.length ? (
          <Empty icon={BarChart3} text={batchId ? 'No students in this batch.' : 'Pick a batch.'} />
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800">
                <th className="px-4 py-2.5">Student</th>
                <th className="px-3 py-2.5 text-center">Present</th>
                <th className="px-3 py-2.5 text-center">Late</th>
                <th className="px-3 py-2.5 text-center">Absent</th>
                <th className="px-3 py-2.5 text-center">Leave</th>
                <th className="px-4 py-2.5 text-right">Attendance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((r) => (
                <tr key={r.studentRef} className={r.percent !== null && r.percent < MIN_PCT ? 'bg-rose-50/40 dark:bg-rose-950/10' : ''}>
                  <td className="px-4 py-2.5">
                    <div className="font-black text-slate-800 dark:text-white">{r.name}</div>
                    <div className="text-[10px] font-bold text-slate-400">{r.studentId || '—'}</div>
                  </td>
                  <td className="px-3 py-2.5 text-center font-bold text-emerald-700">{r.present}</td>
                  <td className="px-3 py-2.5 text-center font-bold text-amber-700">{r.late}</td>
                  <td className="px-3 py-2.5 text-center font-bold text-rose-700">{r.absent}</td>
                  <td className="px-3 py-2.5 text-center font-bold text-indigo-700">{r.leave}</td>
                  <td className={`px-4 py-2.5 text-right font-black ${pctClass(r.percent)}`}>
                    {r.percent === null ? '—' : `${r.percent}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// AUDIT QUEUE
// ---------------------------------------------------------------------------
const FLAG_LABELS = {
  shared_device: 'Same phone used by another student today',
  new_device: 'New phone',
  weak_gps: 'Weak GPS',
  no_device_id: 'Phone not identified',
  out_away: 'Punched out away from branch'
};

function SelfieThumb({ row }) {
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');
  const [big, setBig] = useState(false);
  const ref = row.punchIn?.selfieUrl || '';
  useEffect(() => {
    if (!ref.startsWith('db:')) return undefined;
    let alive = true;
    let made = '';
    attendanceModel.selfie(row.id).then((u) => { made = u; if (alive) setUrl(u); else URL.revokeObjectURL(u); }).catch((e) => alive && setErr(e.message));
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [row.id, ref]);
  if (!ref) return <div className="w-14 h-16 rounded-lg bg-slate-100 dark:bg-slate-800 text-[9px] font-bold text-slate-400 flex items-center justify-center text-center">No selfie</div>;
  if (!ref.startsWith('db:')) return <a href={ref} target="_blank" rel="noreferrer" className="text-[10px] text-indigo-600 underline">Selfie</a>;
  if (err) return <div className="w-14 h-16 rounded-lg bg-slate-100 dark:bg-slate-800 text-[9px] font-bold text-slate-400 flex items-center justify-center text-center p-1" title={err}>Selfie removed</div>;
  return (
    <>
      <button type="button" onClick={() => url && setBig(true)} className="w-14 h-16 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-zoom-in shrink-0">
        {url ? <img src={url} alt={`Selfie of ${row.studentName}`} className="w-full h-full object-cover" /> : <span className="text-[9px] text-slate-400">…</span>}
      </button>
      {big && (
        <div className="fixed inset-0 z-[300] bg-slate-900/70 flex items-center justify-center p-4" onClick={() => setBig(false)}>
          <img src={url} alt={`Selfie of ${row.studentName}`} className="max-h-[80vh] max-w-[90vw] rounded-2xl border-4 border-white" />
        </div>
      )}
    </>
  );
}

function AuditRow({ row, canEdit, onDone }) {
  const [note, setNote] = useState(row.auditNote || '');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const decide = async (decision) => {
    if (decision !== 'approved' && note.trim().length < 3) { setErr('Write a short note for the student.'); return; }
    setBusy(decision);
    setErr('');
    try {
      await attendanceModel.audit(row.id, decision, note.trim());
      onDone();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  };
  const p = row.punchIn || {};
  return (
    <div className="px-4 py-3 grid grid-cols-1 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] gap-3 items-center">
      <div className="min-w-0 flex gap-3">
      <SelfieThumb row={row} />
      <div className="min-w-0">
        <div className="text-xs font-black text-slate-800 dark:text-white truncate">{row.studentName} <span className="text-slate-400 font-bold">{row.studentId}</span></div>
        <div className="text-[10px] font-bold text-slate-500 flex flex-wrap gap-x-3">
          <span>{fmtDay(row.date)}</span>
          <span>{row.batchCode}</span>
          {p.at && <span>In {fmtTime(p.at)}</span>}
          {row.punchOut?.at && <span>Out {fmtTime(row.punchOut.at)}</span>}
          {p.distanceM !== null && p.distanceM !== undefined && <span>{Math.round(p.distanceM)} m from branch</span>}
          {p.lat !== null && p.lat !== undefined && <span>{Number(p.lat).toFixed(4)}, {Number(p.lng).toFixed(4)}</span>}
          {p.accuracyM ? <span>GPS ±{p.accuracyM} m</span> : null}
          {row.status === 'late' && <span className="text-amber-700">Late</span>}
        </div>
        <div className="flex flex-wrap items-center gap-1 mt-1">
          <span className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-black ${AUDIT_BADGE[row.auditStatus] || ''}`}>{row.auditStatus}</span>
          {(row.flags || []).map((fl) => (
            <span key={fl} className="px-1.5 py-0.5 rounded border border-rose-200 bg-rose-50 text-rose-700 text-[10px] font-black">⚠ {FLAG_LABELS[fl] || fl}</span>
          ))}
          {p.lat !== null && p.lat !== undefined && (
            <a href={`https://www.google.com/maps?q=${p.lat},${p.lng}`} target="_blank" rel="noreferrer" className="text-[10px] font-bold text-indigo-600 underline">Map</a>
          )}
        </div>
        {err && <div className="text-[10px] font-bold text-rose-600 mt-1">{err}</div>}
      </div>
      </div>
      <input
        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold focus:outline-none focus:border-indigo-500 disabled:bg-slate-50"
        placeholder="Note for query / reject"
        maxLength={300}
        value={note}
        disabled={!canEdit}
        onChange={(e) => setNote(e.target.value)}
      />
      {canEdit ? (
        <div className="flex gap-1.5">
          <button className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black disabled:opacity-50 cursor-pointer" disabled={!!busy} onClick={() => decide('approved')}><Check className="w-3.5 h-3.5" />Approve</button>
          <button className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-300 text-amber-800 hover:bg-amber-50 text-[11px] font-black disabled:opacity-50 cursor-pointer" disabled={!!busy} onClick={() => decide('query')}><HelpCircle className="w-3.5 h-3.5" />Query</button>
          <button className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-300 text-rose-700 hover:bg-rose-50 text-[11px] font-black disabled:opacity-50 cursor-pointer" disabled={!!busy} onClick={() => decide('rejected')}><X className="w-3.5 h-3.5" />Reject</button>
        </div>
      ) : <span className="text-[10px] font-bold text-slate-400">View only</span>}
    </div>
  );
}

const LEAVE_TYPE = { sick: 'Sick', family: 'Family', exam: 'Exam', other: 'Other' };
const LEAVE_BADGE = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  cancelled: 'bg-slate-100 text-slate-500 border-slate-200'
};

function LeaveTab() {
  const { can } = useAuth();
  const canDecide = can('attendance', 'edit');
  const [status, setStatus] = useState('pending');
  const [rows, setRows] = useState([]);
  const [pending, setPending] = useState(0);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState('');
  const [rejecting, setRejecting] = useState(null); // id
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await attendanceModel.leaves(status);
      setRows(r.data || []);
      setPending(r.pending || 0);
    } catch (e) {
      setRows([]);
      setMsg({ type: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, [status]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => realtimeAdminService.subscribe('all', (ev) => { if (ev?.type === 'leave_updated') load(); }), [load]);

  const decide = async (l, decision) => {
    setBusy(l.id);
    setMsg(null);
    try {
      const r = await attendanceModel.decideLeave(l.id, decision, decision === 'rejected' ? note : '');
      setMsg({ type: 'success', text: `${l.studentName}: ${r.message}` });
      setRejecting(null);
      setNote('');
      load();
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setBusy('');
    }
  };

  return (
    <div className={`${card} overflow-hidden`}>
      <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2"><Plane className="w-4 h-4 text-amber-600" /> Student leave requests</div>
          <div className="text-[11px] font-semibold text-slate-500">Students ask from their portal. Approving marks those class days as “Leave” (never over a present mark).</div>
        </div>
        <div className="flex items-center gap-2">
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${inputCls} !mt-0 !w-auto`} aria-label="Show">
            <option value="pending">Waiting ({pending})</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="cancelled">Cancelled by student</option>
            <option value="all">All</option>
          </select>
          <button className={btnGhost} onClick={load}><RefreshCw className="w-3.5 h-3.5" /></button>
        </div>
      </div>
      {msg && <div className="p-3"><Notice msg={msg} /></div>}
      {loading ? <Loading /> : !rows.length ? (
        <Empty icon={Plane} text={status === 'pending' ? 'No leave request is waiting.' : 'Nothing here.'} />
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((l) => (
            <div key={l.id} className="p-4 grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto] gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-black text-slate-900 dark:text-white">{l.studentName}</span>
                  <span className="text-[10px] font-bold text-slate-400">{l.studentId} · {(l.batchCodes || []).join(', ')}</span>
                  <span className={`px-2 py-0.5 rounded-full border text-[10px] font-black ${LEAVE_BADGE[l.status]}`}>{l.status}</span>
                </div>
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {fmtDay(l.fromDate)}{l.toDate !== l.fromDate ? ` → ${fmtDay(l.toDate)}` : ''} · {l.days} class day{l.days === 1 ? '' : 's'} · {LEAVE_TYPE[l.type] || l.type}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words">“{l.reason}”</div>
                {l.status !== 'pending' && l.decidedByName && (
                  <div className="text-[10px] font-semibold text-slate-400">
                    {l.status} by {l.decidedByName}{l.decisionNote ? ` · “${l.decisionNote}”` : ''}{l.status === 'approved' && l.markedDays ? ` · ${l.markedDays} day(s) marked` : ''}
                  </div>
                )}
              </div>
              {l.status === 'pending' && canDecide && (
                <div className="flex flex-col gap-2 md:items-end">
                  {rejecting === l.id ? (
                    <div className="flex flex-col gap-2 w-full md:w-64">
                      <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Why rejected (student sees this)" className={`${inputCls} !mt-0`} />
                      <div className="flex gap-2 justify-end">
                        <button className={btnGhost} onClick={() => { setRejecting(null); setNote(''); }}>Back</button>
                        <button className={`${btnPrimary} !bg-rose-600 hover:!bg-rose-700`} disabled={busy === l.id || note.trim().length < 3} onClick={() => decide(l, 'rejected')}>Reject</button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <button className={btnGhost} disabled={busy === l.id} onClick={() => { setRejecting(l.id); setNote(''); }}><X className="w-3.5 h-3.5" /> Reject</button>
                      <button className={`${btnPrimary} !bg-emerald-600 hover:!bg-emerald-700`} disabled={busy === l.id} onClick={() => decide(l, 'approved')}><Check className="w-3.5 h-3.5" /> Approve</button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AuditTab() {
  const { can } = useAuth();
  const [status, setStatus] = useState('pending');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setMsg(null);
    try {
      setRows(await attendanceModel.auditQueue(status));
    } catch (e) {
      setRows([]);
      setMsg({ type: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {['pending', 'query', 'rejected', 'approved'].map((s) => (
          <button key={s} onClick={() => setStatus(s)} className={`px-3 py-1.5 rounded-full text-[11px] font-black border cursor-pointer ${status === s ? 'bg-indigo-700 text-white border-indigo-700' : 'bg-white dark:bg-slate-900 text-slate-600 border-slate-200 dark:border-slate-700'}`}>
            {s === 'query' ? 'Query sent' : s[0].toUpperCase() + s.slice(1)}
          </button>
        ))}
        <button className={`${btnGhost} ml-auto`} onClick={load} disabled={loading}><RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />Refresh</button>
      </div>
      <Notice msg={msg} />
      <div className={`${card} overflow-hidden`}>
        {loading ? <Loading /> : !rows.length ? (
          <Empty icon={ShieldQuestion} text={status === 'pending' ? 'No student punches waiting for audit.' : 'Nothing here.'} />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map((r) => <AuditRow key={r.id} row={r} canEdit={can('attendance', 'edit')} onDone={load} />)}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// MAIN
// ---------------------------------------------------------------------------
export function AttendanceView() {
  const [tab, setTab] = useState('mark');
  const [batches, setBatches] = useState([]);
  const [batchId, setBatchId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadBatches = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await attendanceModel.batches();
      setBatches(list);
      setBatchId((cur) => (cur && list.some((b) => b.id === cur) ? cur : (list.find((b) => b.status === 'running') || list[0])?.id || ''));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadBatches(); }, [loadBatches]);

  const TABS = [
    { key: 'mark', label: 'Mark attendance', icon: CalendarCheck },
    { key: 'report', label: 'Report', icon: BarChart3 },
    { key: 'audit', label: 'Audit queue', icon: ShieldQuestion },
    { key: 'leave', label: 'Leave requests', icon: Plane }
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white">Attendance</h1>
          <p className="text-xs font-semibold text-slate-500">Mark daily attendance, see batch reports and audit student self-punches.</p>
        </div>
        <div className="flex gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {TABS.map(({ key, label, icon: Icon }) => (
            <button key={key} onClick={() => setTab(key)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-black cursor-pointer ${tab === key ? 'bg-indigo-700 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
              <Icon className="w-3.5 h-3.5" />{label}
            </button>
          ))}
        </div>
      </div>

      {error && <Notice msg={{ type: 'error', text: error }} />}
      {loading && tab !== 'audit' && tab !== 'leave' ? <Loading /> : (
        <>
          {tab === 'mark' && <MarkTab batches={batches} batchId={batchId} setBatchId={setBatchId} />}
          {tab === 'report' && <ReportTab batches={batches} batchId={batchId} setBatchId={setBatchId} />}
          {tab === 'audit' && <AuditTab />}
          {tab === 'leave' && <LeaveTab />}
        </>
      )}
    </div>
  );
}

export default AttendanceView;
