'use client';

/**
 * STUDENT PORTAL ("My Batch") — opens fully once the admission is approved.
 * Data: GET /api/portal/me (one call). Documents: receipts, certificate, ID card.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard, CalendarCheck, Wallet, BookOpen, Trophy, Contact as IdCard, Award, Briefcase, Clock, User, CheckCircle2,
  AlertTriangle, Download, Printer, Camera, RefreshCw, ExternalLink, MessageCircle, Lock, Circle, MapPin, FileText
} from 'lucide-react';
import { apiFetch } from '../../models/apiClient';
import PunchInCard from '../components/PunchInCard';
import LeaveCard from './LeaveCard';
import {
  rupees, fmtDate, printHtml, receiptHtml, certificateHtml, drawIdCard, downloadCanvas, printIdCard, qrDataUrl, certificateVerifyUrl
} from './portalDocs';

const getJson = async (path) => {
  const res = await apiFetch(path);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.message || 'Could not load. Please try again.');
  return data.data;
};

const postJson = async (path, body) => {
  const res = await apiFetch(path, { method: 'POST', body: JSON.stringify(body || {}) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.message || 'Could not send. Please try again.');
  return data.data;
};

const card = 'bg-white rounded-2xl border border-slate-200/80 shadow-2xs';
const chip = 'px-2 py-0.5 rounded-full text-[10px] font-bold border';
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const ATT_STYLE = {
  present: { label: 'Present', cls: 'bg-emerald-500', text: 'text-emerald-700' },
  late: { label: 'Late', cls: 'bg-amber-400', text: 'text-amber-700' },
  absent: { label: 'Absent', cls: 'bg-rose-500', text: 'text-rose-700' },
  leave: { label: 'Leave', cls: 'bg-sky-400', text: 'text-sky-700' },
  pending: { label: 'Waiting for check', cls: 'bg-slate-300', text: 'text-slate-500' }
};
const INST_STYLE = {
  paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  due: 'bg-amber-50 text-amber-700 border-amber-200',
  overdue: 'bg-rose-50 text-rose-700 border-rose-200',
  upcoming: 'bg-slate-50 text-slate-600 border-slate-200'
};
const KIND_LABEL = { test: 'Test', assignment: 'Assignment', quiz: 'Quiz', project: 'Project' };
const timing = (b) => (b ? `${(b.days || []).join(', ')} · ${b.startTime}–${b.endTime}` : '—');
const pctOf = (score, max) => (typeof score === 'number' && max ? Math.round((score / max) * 100) : null);

function Empty({ icon: Icon = FileText, title, text }) {
  return (
    <div className="p-8 text-center rounded-2xl bg-slate-50 border border-dashed border-slate-200">
      <Icon className="w-9 h-9 text-slate-300 mx-auto" />
      <div className="text-sm font-bold text-slate-700 mt-2">{title}</div>
      {text && <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">{text}</p>}
    </div>
  );
}

function Bar({ value, cls = 'from-blue-600 to-indigo-600' }) {
  return (
    <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
      <div className={`h-full rounded-full bg-gradient-to-r ${cls} transition-all duration-500`} style={{ width: `${Math.max(0, Math.min(100, value || 0))}%` }} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// LOCKED (admission not approved yet)
// ---------------------------------------------------------------------------
function LockedView({ data, photoUrl, onPhotoChanged }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const fileRef = useRef(null);

  const pick = async (file) => {
    if (!file) return;
    setBusy(true);
    setErr('');
    try {
      const photo = await toPhotoJpeg(file);
      const res = await apiFetch('/portal/me/photo', { method: 'PUT', body: JSON.stringify({ photo }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.success === false) throw new Error(j.message || 'Could not save the photo.');
      onPhotoChanged?.();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className={`${card} py-16 sm:py-20 px-6 flex flex-col items-center justify-center text-center`}>
      <div className="relative">
        <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden bg-slate-100 border-4 border-white shadow-xl ring-1 ring-slate-200 flex items-center justify-center">
          {photoUrl ? <img src={photoUrl} alt={data?.student?.name || 'Your photo'} className="w-full h-full object-cover" /> : <User className="w-12 h-12 text-slate-300" />}
        </div>
        {!data?.student?.photoLocked && (
          <>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              title={photoUrl ? 'Change photo' : 'Add your photo'}
              className="absolute -bottom-1 -right-1 w-9 h-9 rounded-full bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center shadow-md disabled:opacity-60 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          </>
        )}
      </div>

      <div className="flex items-center gap-2 mt-6">
        <img src="/logo.png" alt="" className="w-8 h-8 sm:w-9 sm:h-9 object-contain" onError={(e) => { e.target.src = '/logo-icon.png'; }} />
        <img src="/brand-text-logo.png" alt="Code Guru" className="h-5 sm:h-6 w-auto object-contain" />
      </div>
      <h3 className="text-2xl font-bold text-slate-900 font-heading mt-3">Welcome{data?.student?.name ? `, ${data.student.name.split(' ')[0]}` : ''}!</h3>
      <p className="text-xs text-slate-500 mt-2 max-w-xs">Your batch, attendance, fees, ID card and certificate will show here once the institute confirms your admission.</p>
      {busy && <p className="text-[11px] font-semibold text-blue-600 mt-3">Saving your photo…</p>}
      {err && <p className="text-[11px] font-semibold text-rose-600 mt-3">{err}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// OVERVIEW
// ---------------------------------------------------------------------------
function OverviewTab({ data, go }) {
  const b = data.batches.find((x) => x.status === 'running') || data.batches[0];
  const a = data.admissions[0];
  const lastTopic = b?.topics?.[0];
  const homework = (b?.topics || []).find((t) => t.homework);
  const recent = data.results.slice(0, 3);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      <div className="lg:col-span-2 space-y-5">
        {b ? (
          <div className={`${card} p-5 space-y-4`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200">{b.code}</span>
              <span className={`${chip} ${b.status === 'running' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : b.status === 'completed' ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-slate-50 text-slate-600 border-slate-200'}`}>
                {b.status === 'running' ? 'Running' : b.status === 'completed' ? 'Completed' : 'Starting soon'}
              </span>
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 font-heading">{b.courseName}</h2>
              <p className="text-xs text-slate-500">{b.name}</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Info icon={Clock} label="Class timing" value={timing(b)} />
              <Info icon={User} label="Teacher" value={b.teacherName || 'Will be assigned'} />
              <Info icon={CalendarCheck} label="Started" value={fmtDate(b.startDate)} />
              <Info icon={Award} label="Ends" value={fmtDate(b.endDate)} />
            </div>
            {b.progress !== null && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-semibold"><span className="text-slate-700">Course progress</span><span className="text-blue-600">{b.progress}%</span></div>
                <Bar value={b.progress} />
                <div className="text-[11px] text-slate-500">{b.topicsCount} topics taught so far</div>
              </div>
            )}
          </div>
        ) : (
          <Empty icon={BookOpen} title="Batch not assigned yet" text="The office will put you in a batch soon. Your class timing and teacher will show here." />
        )}

        <div className={`${card} p-5 space-y-3`}>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Latest class</h3>
            {b?.topics?.length > 0 && <button onClick={() => go('course')} className="text-xs font-bold text-blue-600 cursor-pointer">All topics →</button>}
          </div>
          {lastTopic ? (
            <div className="space-y-2">
              <div className="text-[11px] text-slate-500">{fmtDate(lastTopic.date)}{lastTopic.by ? ` · ${lastTopic.by}` : ''}</div>
              <div className="text-sm font-semibold text-slate-900">{lastTopic.title}</div>
              {lastTopic.details && <p className="text-xs text-slate-600 whitespace-pre-wrap">{lastTopic.details}</p>}
            </div>
          ) : <p className="text-xs text-slate-500">Your teacher has not added a topic yet.</p>}
          {homework && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 whitespace-pre-wrap">
              <b>Homework ({fmtDate(homework.date)}):</b> {homework.homework}
            </div>
          )}
        </div>
      </div>

      <div className="space-y-5">
        {a && a.fee.balance > 0 && (
          <div className={`p-5 rounded-2xl border ${a.fee.overdue > 0 ? 'bg-rose-50 border-rose-200' : 'bg-amber-50 border-amber-200'} space-y-2`}>
            <div className={`text-xs font-bold flex items-center gap-1.5 ${a.fee.overdue > 0 ? 'text-rose-700' : 'text-amber-700'}`}>
              <AlertTriangle className="w-4 h-4" /> {a.fee.overdue > 0 ? `Fee overdue: ${rupees(a.fee.overdue)}` : 'Next fee instalment'}
            </div>
            <div className="text-2xl font-bold text-slate-900">{rupees(a.fee.nextDueAmount || a.fee.balance)}</div>
            <div className="text-xs text-slate-600">{a.fee.nextDueDate ? `Due by ${fmtDate(a.fee.nextDueDate)}` : 'Pay at the branch office'}</div>
            <button onClick={() => go('fees')} className="text-xs font-bold text-slate-900 underline cursor-pointer">See fee details</button>
          </div>
        )}
        <div className={`${card} p-5 space-y-3`}>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Recent results</h3>
            {data.results.length > 0 && <button onClick={() => go('results')} className="text-xs font-bold text-blue-600 cursor-pointer">All →</button>}
          </div>
          {recent.length ? recent.map((r) => {
            const p = pctOf(r.score, r.maxMarks);
            return (
              <div key={r.id} className="flex items-center justify-between text-xs">
                <div className="min-w-0"><div className="font-semibold text-slate-900 truncate">{r.title}</div><div className="text-slate-500">{fmtDate(r.date)}</div></div>
                <div className={`font-bold ${r.absent ? 'text-rose-600' : p >= 60 ? 'text-emerald-600' : 'text-amber-600'}`}>{r.absent ? 'Absent' : r.score === null ? '—' : `${r.score}/${r.maxMarks}`}</div>
              </div>
            );
          }) : <p className="text-xs text-slate-500">No test results yet.</p>}
        </div>
        <div className={`${card} p-5 space-y-2`}>
          <h3 className="text-sm font-bold text-slate-900">Need help?</h3>
          <a href="/chat" className="flex items-center gap-2 text-xs font-semibold text-slate-700 hover:text-blue-600"><MessageCircle className="w-4 h-4" /> Chat with your teacher / office</a>
          {data.branch?.phone && <a href={`tel:${data.branch.phone.replace(/[^\d+]/g, '')}`} className="flex items-center gap-2 text-xs font-semibold text-slate-700 hover:text-blue-600"><MapPin className="w-4 h-4" /> {data.branch.title} · {data.branch.phone}</a>}
        </div>
      </div>
    </div>
  );
}

function Info({ icon: Icon, label, value }) {
  return (
    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
      <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">{label}</div>
      <div className="text-xs font-bold text-slate-900 mt-0.5 flex items-start gap-1"><Icon className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" /><span>{value}</span></div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ATTENDANCE (calendar per month)
// ---------------------------------------------------------------------------
function AttendanceTab({ data }) {
  const [batchId, setBatchId] = useState(String(data.batches[0]?.id || ''));
  const b = data.batches.find((x) => String(x.id) === batchId) || data.batches[0];
  const months = useMemo(() => {
    const set = new Set([data.today.slice(0, 7), ...(b?.records || []).map((r) => r.date.slice(0, 7))]);
    return [...set].sort().reverse();
  }, [b, data.today]);
  const [month, setMonth] = useState(months[0]);
  useEffect(() => { setMonth(months[0]); }, [months]);
  if (!b) return <Empty icon={CalendarCheck} title="No batch yet" text="Attendance shows here once you are in a batch." />;

  const recOf = new Map((b.records || []).map((r) => [r.date, r]));
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
  const a = b.attendance;
  const issues = (b.records || []).filter((r) => r.note);

  return (
    <div className="space-y-5">
      {data.batches.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {data.batches.map((x) => (
            <button key={x.id} onClick={() => setBatchId(String(x.id))} className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${String(x.id) === String(b.id) ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}>{x.code}</button>
          ))}
        </div>
      )}
      <LeaveCard />
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className={`${card} p-4 col-span-2 sm:col-span-1`}>
          <div className="text-[10px] font-semibold text-slate-400 uppercase">Attendance</div>
          <div className={`text-3xl font-bold ${a.percent === null ? 'text-slate-400' : a.percent >= 75 ? 'text-emerald-600' : 'text-rose-600'}`}>{a.percent === null ? '—' : `${a.percent}%`}</div>
          <div className="text-[10px] text-slate-500">75% needed for certificate</div>
        </div>
        {['present', 'late', 'absent', 'leave'].map((k) => (
          <div key={k} className={`${card} p-4`}>
            <div className="text-[10px] font-semibold text-slate-400 uppercase flex items-center gap-1.5"><span className={`w-2 h-2 rounded-full ${ATT_STYLE[k].cls}`} />{ATT_STYLE[k].label}</div>
            <div className="text-2xl font-bold text-slate-900">{a[k]}</div>
          </div>
        ))}
      </div>

      <div className={`${card} p-5 space-y-4`}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900">{first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h3>
          <select value={month} onChange={(e) => setMonth(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white">
            {months.map((mo) => <option key={mo} value={mo}>{new Date(`${mo}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' })}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-7 gap-1.5 text-center">
          {DAY_NAMES.map((d) => <div key={d} className="text-[10px] font-bold text-slate-400 pb-1">{d}</div>)}
          {cells.map((d, i) => {
            if (!d) return <div key={`x${i}`} />;
            const r = recOf.get(d);
            const st = r ? (r.status || 'pending') : null;
            const classDay = (b.days || []).includes(DAY_NAMES[(new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7]);
            return (
              <div key={d} title={st ? ATT_STYLE[st].label : ''} className={`h-11 sm:h-12 rounded-xl flex flex-col items-center justify-center text-xs font-semibold border ${d === data.today ? 'border-blue-500' : 'border-transparent'} ${st ? 'bg-slate-50' : classDay && d < data.today ? 'bg-white' : 'bg-white text-slate-300'}`}>
                <span className={st ? 'text-slate-900' : classDay ? 'text-slate-600' : ''}>{Number(d.slice(8))}</span>
                {st && <span className={`w-2 h-2 rounded-full mt-0.5 ${ATT_STYLE[st].cls}`} />}
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
          {Object.entries(ATT_STYLE).map(([k, v]) => <span key={k} className="flex items-center gap-1"><span className={`w-2 h-2 rounded-full ${v.cls}`} />{v.label}</span>)}
        </div>
      </div>

      {issues.length > 0 && (
        <div className={`${card} p-5 space-y-2`}>
          <h3 className="text-sm font-bold text-slate-900">Teacher notes on your punch-ins</h3>
          {issues.map((r) => (
            <div key={r.date} className="text-xs p-3 rounded-xl bg-orange-50 border border-orange-200 text-orange-900"><b>{fmtDate(r.date)}:</b> {r.note} <span className="text-orange-600">({r.auditStatus})</span></div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// FEES
// ---------------------------------------------------------------------------
function FeesTab({ data }) {
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const f = data.fees;
  const download = async (r) => {
    setBusy(String(r.id));
    setErr('');
    try {
      const rec = await getJson(`/finance/me/receipts/${r.id}`);
      printHtml(receiptHtml(rec, window.location.origin), r.receiptNo);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          ['Total fee', f.total, 'text-slate-900'],
          ['Paid', f.paid, 'text-emerald-600'],
          ['Balance', f.balance, f.balance > 0 ? 'text-amber-600' : 'text-slate-900'],
          ['Overdue', f.overdue, f.overdue > 0 ? 'text-rose-600' : 'text-slate-400']
        ].map(([l, v, c]) => (
          <div key={l} className={`${card} p-4`}>
            <div className="text-[10px] font-semibold text-slate-400 uppercase">{l}</div>
            <div className={`text-xl font-bold ${c}`}>{rupees(v)}</div>
          </div>
        ))}
      </div>

      {data.admissions.map((a) => (
        <div key={a.id} className={`${card} p-5 space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-slate-900">{a.courseName}</div>
              <div className="text-[11px] text-slate-500">Admission {a.admissionNo} · {fmtDate(a.approvedAt)}</div>
            </div>
            {a.isFree
              ? <span className={`${chip} bg-indigo-50 text-indigo-700 border-indigo-200`}>Free / scholarship</span>
              : a.fee.balance <= 0
                ? <span className={`${chip} bg-emerald-50 text-emerald-700 border-emerald-200`}>Fully paid</span>
                : <span className={`${chip} bg-amber-50 text-amber-700 border-amber-200`}>{rupees(a.fee.balance)} left</span>}
          </div>
          {!a.isFree && (
            <>
              <div className="space-y-1">
                <Bar value={a.fee.fee ? (a.fee.paid / a.fee.fee) * 100 : 100} cls="from-emerald-500 to-teal-500" />
                <div className="text-[11px] text-slate-500">{rupees(a.fee.paid)} of {rupees(a.fee.fee)} paid</div>
              </div>
              {a.fee.installments.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead><tr className="text-left text-[10px] uppercase text-slate-400 border-b border-slate-100"><th className="py-2">#</th><th>Due date</th><th className="text-right">Amount</th><th className="text-right">Paid</th><th className="text-right">Status</th></tr></thead>
                    <tbody className="divide-y divide-slate-50">
                      {a.fee.installments.map((i) => (
                        <tr key={i.no}>
                          <td className="py-2 font-semibold">{i.no}</td>
                          <td>{fmtDate(i.dueDate)}</td>
                          <td className="text-right">{rupees(i.amount)}</td>
                          <td className="text-right">{rupees(i.paid)}</td>
                          <td className="text-right"><span className={`${chip} ${INST_STYLE[i.status]}`}>{i.status}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      ))}

      <div className={`${card} p-5 space-y-3`}>
        <h3 className="text-sm font-bold text-slate-900">Receipts</h3>
        {err && <div className="text-xs text-rose-600 font-semibold">{err}</div>}
        {f.receipts.length ? (
          <div className="divide-y divide-slate-100">
            {f.receipts.map((r) => (
              <div key={r.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900">{rupees(r.amount)} <span className="text-[11px] font-semibold text-slate-500">· {r.mode.toUpperCase()}</span></div>
                  <div className="text-[11px] text-slate-500 truncate">{r.receiptNo} · {fmtDate(r.paidOn)} · {r.courseName}</div>
                </div>
                <button onClick={() => download(r)} disabled={busy === String(r.id)} className="shrink-0 px-3 py-2 rounded-xl bg-slate-900 text-white text-[11px] font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer">
                  <Download className="w-3.5 h-3.5" /> {busy === String(r.id) ? 'Opening…' : r.gst ? 'Invoice' : 'Receipt'}
                </button>
              </div>
            ))}
          </div>
        ) : <p className="text-xs text-slate-500">No payment yet.</p>}
        <p className="text-[10px] text-slate-400">Tip: in the print window choose “Save as PDF” to keep a copy.</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// COURSE & SYLLABUS
// ---------------------------------------------------------------------------
function CourseTab({ data }) {
  const a = data.admissions[0];
  const b = data.batches.find((x) => String(x.id) === String(a?.batchId)) || data.batches[0];
  const c = a?.course;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
      <div className="lg:col-span-3 space-y-5">
        <div className={`${card} p-5 space-y-4`}>
          <div>
            <h3 className="text-base font-bold text-slate-900 font-heading">{a?.courseName}</h3>
            <div className="text-[11px] text-slate-500">{[c?.duration, c?.level].filter(Boolean).join(' · ')}</div>
          </div>
          {c?.technologies?.length > 0 && (
            <div className="flex flex-wrap gap-1.5">{c.technologies.map((t) => <span key={t} className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-[11px] font-semibold">{t}</span>)}</div>
          )}
          <div>
            <div className="text-xs font-bold text-slate-700 mb-2">Syllabus</div>
            {c?.modules?.length ? (
              <ol className="space-y-2">
                {c.modules.map((mod, i) => (
                  <li key={`${mod.title}-${i}`} className="flex gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <span className="w-6 h-6 rounded-full bg-white border border-slate-200 text-[11px] font-bold text-slate-600 flex items-center justify-center shrink-0">{i + 1}</span>
                    <div><div className="text-xs font-bold text-slate-900">{mod.title}</div>{mod.desc && <div className="text-[11px] text-slate-500 mt-0.5">{mod.desc}</div>}</div>
                  </li>
                ))}
              </ol>
            ) : <p className="text-xs text-slate-500">Your teacher will share the syllabus in class.</p>}
          </div>
          {c?.projects?.length > 0 && (
            <div>
              <div className="text-xs font-bold text-slate-700 mb-2">Projects you will build</div>
              <div className="grid sm:grid-cols-2 gap-2">
                {c.projects.map((p, i) => (
                  <div key={`${p.name}-${i}`} className="p-3 rounded-xl border border-slate-100"><div className="text-xs font-bold text-slate-900">{p.name}</div><div className="text-[11px] text-blue-600">{p.tech}</div>{p.desc && <div className="text-[11px] text-slate-500 mt-0.5">{p.desc}</div>}</div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="lg:col-span-2">
        <div className={`${card} p-5 space-y-3`}>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Daily topics &amp; homework</h3>
            <span className="text-[11px] text-slate-500">{b?.topicsCount || 0} classes</span>
          </div>
          {b?.topics?.length ? (
            <ol className="relative border-l-2 border-slate-100 ml-2 space-y-4">
              {b.topics.map((t) => (
                <li key={t.id} className="pl-4 relative">
                  <Circle className="w-3 h-3 absolute -left-[7px] top-1 text-blue-600 fill-white" />
                  <div className="text-[10px] text-slate-400">{fmtDate(t.date)}{t.by ? ` · ${t.by}` : ''}</div>
                  <div className="text-xs font-bold text-slate-900">{t.title}</div>
                  {t.details && <div className="text-[11px] text-slate-600 whitespace-pre-wrap">{t.details}</div>}
                  {t.homework && <div className="mt-1 px-2.5 py-1.5 rounded-lg bg-amber-50 text-[11px] text-amber-900 whitespace-pre-wrap"><b>Homework:</b> {t.homework}</div>}
                </li>
              ))}
            </ol>
          ) : <p className="text-xs text-slate-500">Topics taught in class will show here day by day.</p>}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// RESULTS
// ---------------------------------------------------------------------------
function ResultsTab({ data }) {
  const rows = data.results;
  if (!rows.length) return <Empty icon={Trophy} title="No results yet" text="Marks of your tests, assignments and projects will show here when your teacher publishes them." />;
  const scored = rows.filter((r) => typeof r.score === 'number' && r.maxMarks);
  const avg = scored.length ? Math.round(scored.reduce((s, r) => s + (r.score / r.maxMarks) * 100, 0) / scored.length) : null;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3">
        <div className={`${card} p-4`}><div className="text-[10px] font-semibold text-slate-400 uppercase">Average</div><div className="text-2xl font-bold text-blue-600">{avg === null ? '—' : `${avg}%`}</div></div>
        <div className={`${card} p-4`}><div className="text-[10px] font-semibold text-slate-400 uppercase">Tests taken</div><div className="text-2xl font-bold text-slate-900">{scored.length}</div></div>
        <div className={`${card} p-4`}><div className="text-[10px] font-semibold text-slate-400 uppercase">Missed</div><div className="text-2xl font-bold text-rose-600">{rows.filter((r) => r.absent).length}</div></div>
      </div>
      <div className={`${card} divide-y divide-slate-100`}>
        {rows.map((r) => {
          const p = pctOf(r.score, r.maxMarks);
          return (
            <div key={r.id} className="p-4 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900">{r.title}</div>
                  <div className="text-[11px] text-slate-500">{KIND_LABEL[r.kind] || r.kind} · {fmtDate(r.date)}{r.batchCode ? ` · ${r.batchCode}` : ''}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className={`text-lg font-bold ${r.absent ? 'text-rose-600' : p === null ? 'text-slate-400' : p >= 60 ? 'text-emerald-600' : p >= 35 ? 'text-amber-600' : 'text-rose-600'}`}>{r.absent ? 'Absent' : r.score === null ? '—' : `${r.score}/${r.maxMarks}`}</div>
                  {p !== null && <div className="text-[10px] text-slate-500">{p}%</div>}
                </div>
              </div>
              {p !== null && <Bar value={p} cls={p >= 60 ? 'from-emerald-500 to-teal-500' : 'from-amber-400 to-orange-500'} />}
              <div className="flex flex-wrap gap-x-4 text-[11px] text-slate-500">
                {r.average !== null && <span>Class average {r.average}</span>}
                {r.highest !== null && <span>Highest {r.highest}</span>}
              </div>
              {r.remark && <div className="text-[11px] p-2 rounded-lg bg-slate-50 text-slate-700"><b>Teacher:</b> {r.remark}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ID CARD
// ---------------------------------------------------------------------------
const toPhotoJpeg = (file) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => {
    // centre crop to 4:5, 400×500
    const ratio = 4 / 5;
    let sw = img.naturalWidth;
    let sh = img.naturalHeight;
    let sx = 0;
    let sy = 0;
    if (sw / sh > ratio) { sw = sh * ratio; sx = (img.naturalWidth - sw) / 2; } else { sh = sw / ratio; sy = (img.naturalHeight - sh) / 4; }
    const c = document.createElement('canvas');
    c.width = 400;
    c.height = 500;
    c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, 400, 500);
    let q = 0.82;
    let url = c.toDataURL('image/jpeg', q);
    while (url.length * 0.75 > 55 * 1024 && q > 0.35) { q -= 0.08; url = c.toDataURL('image/jpeg', q); }
    URL.revokeObjectURL(img.src);
    resolve(url);
  };
  img.onerror = () => reject(new Error('Could not read that photo.'));
  img.src = URL.createObjectURL(file);
});

function IdCardTab({ data, photoUrl, onPhotoChanged }) {
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(null);
  const canvasRef = useRef(null);
  const fileRef = useRef(null);

  const render = useCallback(async () => {
    const c = await drawIdCard({ card: data.idCard, branch: data.branch, photoUrl, origin: window.location.origin });
    canvasRef.current = c;
    setPreview(c.toDataURL('image/png'));
  }, [data, photoUrl]);
  useEffect(() => { render(); }, [render]);

  const expired = data.idCard.validTill && new Date(data.idCard.validTill) < new Date();

  const pick = async (file) => {
    if (!file) return;
    setBusy('photo');
    setMsg(null);
    try {
      const photo = await toPhotoJpeg(file);
      const res = await apiFetch('/portal/me/photo', { method: 'PUT', body: JSON.stringify({ photo }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.success === false) throw new Error(j.message || 'Could not save the photo.');
      setMsg({ ok: true, text: j.message });
      onPhotoChanged();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy('');
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
      <div className={`${card} p-5 lg:col-span-3 space-y-4`}>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Your ID card</h3>
          {expired && <span className={`${chip} bg-rose-50 text-rose-700 border-rose-200`}>Expired</span>}
        </div>
        <div className="rounded-2xl bg-slate-100 p-3 sm:p-5 flex items-center justify-center min-h-[240px]">
          {preview ? <img src={preview} alt="Student ID card front and back" className="w-full max-w-xl drop-shadow-lg" /> : <RefreshCw className="w-6 h-6 text-slate-400 animate-spin" />}
        </div>
        <div className="flex flex-wrap gap-2">
          <button disabled={!preview} onClick={() => downloadCanvas(canvasRef.current, `${data.idCard.studentId || 'student'}-id-card.png`)} className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer">
            <Download className="w-4 h-4" /> Download ID card
          </button>
          <button disabled={!preview} onClick={() => printIdCard(canvasRef.current, `${data.idCard.studentId} ID card`)} className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer">
            <Printer className="w-4 h-4" /> Print
          </button>
        </div>
      </div>
      <div className={`${card} p-5 lg:col-span-2 space-y-4`}>
        <h3 className="text-sm font-bold text-slate-900">Photo for the card</h3>
        <div className="flex items-center gap-4">
          <div className="w-24 h-30 aspect-[4/5] rounded-xl overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center">
            {photoUrl ? <img src={photoUrl} alt="Your ID photo" className="w-full h-full object-cover" /> : <User className="w-8 h-8 text-slate-300" />}
          </div>
          <div className="text-[11px] text-slate-500 space-y-1">
            <p>Use a clear, front-facing photo with a plain background — like a passport photo.</p>
            {data.student.photoLocked && <p className="text-indigo-600 font-semibold flex items-center gap-1"><Lock className="w-3 h-3" /> Checked and locked by the institute</p>}
          </div>
        </div>
        {!data.student.photoLocked && (
          <>
            <button onClick={() => fileRef.current?.click()} disabled={busy === 'photo'} className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer">
              <Camera className="w-4 h-4" /> {busy === 'photo' ? 'Saving…' : photoUrl ? 'Change photo' : 'Add photo'}
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
          </>
        )}
        {msg && <div className={`p-3 rounded-xl text-xs font-semibold ${msg.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{msg.text}</div>}
        <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-2 text-[11px]">
          <div><div className="text-slate-400">Student ID</div><div className="font-bold text-slate-900">{data.idCard.studentId}</div></div>
          <div><div className="text-slate-400">Admission</div><div className="font-bold text-slate-900">{data.idCard.admissionNo}</div></div>
          <div><div className="text-slate-400">Issued</div><div className="font-bold text-slate-900">{fmtDate(data.idCard.issuedOn)}</div></div>
          <div><div className="text-slate-400">Valid till</div><div className={`font-bold ${expired ? 'text-rose-600' : 'text-slate-900'}`}>{fmtDate(data.idCard.validTill)}</div></div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// CERTIFICATE
// ---------------------------------------------------------------------------
/** One not-yet-issued admission: apply / pending / rejected, with the eligibility checklist. */
function CertificateApplyCard({ admission, batch, feeBalance, onApplied }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const cert = admission.certificate || { status: 'none' };
  const att = batch?.attendance?.percent;
  const checks = [
    { label: 'Course completed', ok: batch?.status === 'completed' || admission.status === 'completed', hint: batch?.endDate ? `Batch ends ${fmtDate(batch.endDate)}` : '' },
    { label: 'Attendance 75% or more', ok: att !== null && att !== undefined && att >= 75, hint: att === null || att === undefined ? 'No attendance yet' : `Now ${att}%` },
    { label: 'All fees paid', ok: feeBalance <= 0, hint: feeBalance > 0 ? `${rupees(feeBalance)} left` : '' }
  ];

  const apply = async () => {
    setBusy(true);
    setErr('');
    try {
      await postJson('/portal/me/certificate-request', { admissionId: admission.id });
      await onApplied();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`${card} p-6 space-y-5`}>
      <div className="flex items-start gap-4">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0"><Award className="w-6 h-6 text-amber-600" /></div>
        <div>
          <h3 className="text-base font-bold text-slate-900">{admission.courseName}</h3>
          <p className="text-xs text-slate-500 mt-1">
            {cert.status === 'pending' && 'Your request is sent. The institute will review and issue it.'}
            {cert.status === 'rejected' && 'Your last request was not approved — see the reason below.'}
            {cert.status === 'none' && 'Apply once you are done — the institute will review and issue your certificate.'}
          </p>
        </div>
      </div>
      <div className="space-y-2">
        {checks.map((c) => (
          <div key={c.label} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100">
            <span className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              {c.ok ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <Circle className="w-4 h-4 text-slate-300" />} {c.label}
            </span>
            {c.hint && <span className="text-[11px] text-slate-500">{c.hint}</span>}
          </div>
        ))}
      </div>
      {cert.status === 'pending' && (
        <div className="flex items-center gap-2 text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
          <Clock className="w-4 h-4" /> Pending with the institute
        </div>
      )}
      {cert.status === 'rejected' && cert.rejectReason && (
        <div className="flex items-start gap-2 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> {cert.rejectReason}
        </div>
      )}
      {err && <div className="text-xs text-rose-600 font-semibold">{err}</div>}
      {(cert.status === 'none' || cert.status === 'rejected') && (
        <button onClick={apply} disabled={busy} className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer">
          <FileText className="w-4 h-4" /> {busy ? 'Sending…' : cert.status === 'rejected' ? 'Apply again' : 'Apply for certificate'}
        </button>
      )}
    </div>
  );
}

function CertificateTab({ data, onApplied }) {
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const open = async (c) => {
    setBusy(String(c.id));
    setErr('');
    try {
      const d = await getJson(`/portal/me/certificates/${c.id}`);
      const origin = window.location.origin;
      const qr = await qrDataUrl(certificateVerifyUrl(d.certNo, origin));
      printHtml(certificateHtml(d, origin, qr), c.certNo);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  };
  // admissions whose certificate is not issued yet still need the apply/pending/rejected card
  const pendingAdmissions = data.admissions.filter((a) => (a.certificate?.status || 'none') !== 'issued');
  return (
    <div className="space-y-4">
      {err && <div className="text-xs text-rose-600 font-semibold">{err}</div>}
      {data.certificates.map((c) => (
        <div key={c.id} className="rounded-2xl p-5 sm:p-6 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-amber-400/30">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-400/15 border border-amber-400/40 flex items-center justify-center"><Award className="w-7 h-7 text-amber-400" /></div>
            <div>
              <div className="text-[11px] font-bold text-amber-400 uppercase tracking-wide">Certificate of internship completion</div>
              <div className="text-lg font-bold">{c.courseName}</div>
              <div className="text-[11px] text-slate-300">{c.certNo} · Issued {fmtDate(c.issueDate)}{c.grade ? ` · Grade ${c.grade}` : ''}</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => open(c)} disabled={busy === String(c.id)} className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-900 text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer">
              <Download className="w-4 h-4" /> {busy === String(c.id) ? 'Opening…' : 'Download'}
            </button>
            <a href={`/verify/${encodeURIComponent(c.certNo)}`} target="_blank" rel="noreferrer" className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1.5">
              <ExternalLink className="w-4 h-4" /> Verify link
            </a>
          </div>
        </div>
      ))}
      {data.certificates.length > 0 && <p className="text-[11px] text-slate-500">Share the verify link with employers — anyone can check your certificate is real.</p>}
      {pendingAdmissions.map((a) => {
        const b = data.batches.find((x) => String(x.id) === String(a.batchId)) || data.batches.find((x) => x.courseName === a.courseName);
        return (
          <CertificateApplyCard
            key={a.id}
            admission={a}
            batch={b}
            feeBalance={a.fee?.balance ?? data.fees.balance}
            onApplied={onApplied}
          />
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// PLACEMENT
// ---------------------------------------------------------------------------
const PLACE_KIND = { job: 'Job', internship: 'Internship', industry_visit: 'Industry visit' };
function PlacementTab({ data }) {
  if (!data.placements.length) return <Empty icon={Briefcase} title="No placement records yet" text="Interviews, internships and industry visits arranged by the institute will show here." />;
  return (
    <div className={`${card} divide-y divide-slate-100`}>
      {data.placements.map((p) => (
        <div key={p._id} className="p-4 flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-bold text-slate-900">{p.company || 'Company'}{p.role ? ` · ${p.role}` : ''}</div>
            <div className="text-[11px] text-slate-500">{PLACE_KIND[p.kind] || p.kind} · {fmtDate(p.eventDate)}{p.packageLpa ? ` · ${p.packageLpa} LPA` : ''}</div>
          </div>
          {p.status && <span className={`${chip} bg-slate-50 text-slate-700 border-slate-200 capitalize`}>{String(p.status).replace(/_/g, ' ')}</span>}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// MAIN
// ---------------------------------------------------------------------------
const TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { id: 'fees', label: 'Fees', icon: Wallet },
  { id: 'course', label: 'Course & Syllabus', icon: BookOpen },
  { id: 'results', label: 'Results', icon: Trophy },
  { id: 'idcard', label: 'ID Card', icon: IdCard },
  { id: 'certificate', label: 'Certificate', icon: Award },
  { id: 'placement', label: 'Placement', icon: Briefcase }
];

export default function StudentPortal({ onData, onPhotoUrl }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('overview');
  const [photoUrl, setPhotoUrl] = useState('');

  // Mirror the photo URL up to the page banner (MyBatchPage) too, so the
  // same photo shows there instead of just the initial letter.
  useEffect(() => { onPhotoUrl?.(photoUrl); }, [photoUrl, onPhotoUrl]);

  const loadPhoto = useCallback(async () => {
    try {
      const res = await apiFetch('/portal/me/photo');
      if (!res.ok) { setPhotoUrl(''); return; }
      const url = URL.createObjectURL(await res.blob());
      setPhotoUrl((old) => { if (old) URL.revokeObjectURL(old); return url; });
    } catch {
      setPhotoUrl('');
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const d = await getJson('/portal/me');
      setData(d);
      setError('');
      if (onData) onData(d);
      if (d.student?.hasPhoto) loadPhoto();
    } catch (e) {
      setError(e.message);
    }
  }, [loadPhoto, onData]);

  useEffect(() => { load(); }, [load]);

  if (error && !data) {
    return (
      <div className={`${card} p-8 text-center space-y-3`}>
        <AlertTriangle className="w-8 h-8 text-rose-400 mx-auto" />
        <div className="text-sm font-bold text-slate-800">{error}</div>
        <button onClick={load} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer">Try again</button>
      </div>
    );
  }
  if (!data) {
    return <div className={`${card} p-12 text-center text-xs font-semibold text-slate-400`}>Loading your portal…</div>;
  }
  if (!data.unlocked) {
    return (
      <div className="space-y-6">
        <PunchInCard />
        <LockedView data={data} photoUrl={photoUrl} onPhotoChanged={load} />
      </div>
    );
  }

  const b = data.batches.find((x) => x.status === 'running') || data.batches[0];
  const stats = [
    { label: 'Attendance', value: b?.attendance?.percent === null || b?.attendance?.percent === undefined ? '—' : `${b.attendance.percent}%`, sub: b ? `${b.attendance.present + b.attendance.late} classes attended` : 'No batch yet', tone: (b?.attendance?.percent ?? 100) >= 75 ? 'text-emerald-600' : 'text-rose-600', tab: 'attendance', icon: CalendarCheck },
    { label: 'Fee balance', value: rupees(data.fees.balance), sub: data.fees.balance > 0 ? `${rupees(data.fees.paid)} paid` : 'All paid', tone: data.fees.overdue > 0 ? 'text-rose-600' : data.fees.balance > 0 ? 'text-amber-600' : 'text-emerald-600', tab: 'fees', icon: Wallet },
    { label: 'Course progress', value: b?.progress === null || b?.progress === undefined ? '—' : `${b.progress}%`, sub: b ? `${b.topicsCount} topics taught` : '', tone: 'text-blue-600', tab: 'course', icon: BookOpen },
    { label: 'Certificate', value: data.certificates.length ? 'Issued' : 'Pending', sub: data.certificates[0]?.certNo || 'After course completion', tone: data.certificates.length ? 'text-amber-600' : 'text-slate-500', tab: 'certificate', icon: Award }
  ];
  const tabs = TABS.filter((t) => t.id !== 'placement' || data.placements.length);

  return (
    <div className="space-y-6">
      <PunchInCard />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {stats.map((s) => (
          <button key={s.label} onClick={() => setTab(s.tab)} className={`${card} p-4 text-left hover:border-blue-300 hover:shadow-md transition-all cursor-pointer`}>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">{s.label}</span>
              <s.icon className="w-4 h-4 text-slate-300" />
            </div>
            <div className={`text-xl sm:text-2xl font-bold mt-1 ${s.tone}`}>{s.value}</div>
            <div className="text-[11px] text-slate-500 truncate">{s.sub}</div>
          </button>
        ))}
      </div>

      <div className="sticky top-16 z-20 -mx-3 sm:mx-0 px-3 sm:px-0 py-2 bg-slate-50/90 backdrop-blur-sm sm:bg-transparent sm:backdrop-blur-0">
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar bg-white sm:p-1.5 rounded-2xl sm:border sm:border-slate-200/80">
          {tabs.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)} className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${tab === t.id ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'}`}>
              <t.icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'overview' && <OverviewTab data={data} go={setTab} />}
      {tab === 'attendance' && <AttendanceTab data={data} />}
      {tab === 'fees' && <FeesTab data={data} />}
      {tab === 'course' && <CourseTab data={data} />}
      {tab === 'results' && <ResultsTab data={data} />}
      {tab === 'idcard' && <IdCardTab data={data} photoUrl={photoUrl} onPhotoChanged={load} />}
      {tab === 'certificate' && <CertificateTab data={data} onApplied={load} />}
      {tab === 'placement' && <PlacementTab data={data} />}
    </div>
  );
}
