/**
 * WhatsApp messages from the admin panel:
 *  - FeeRemindersModal: students with fees overdue / due in 3 days → send reminders
 *  - WelcomeButton: admission welcome (Student ID + how to log in)
 *  - BroadcastView: one message to a filtered list of leads or students, plus the log
 * Messages go through the WhatsApp Cloud API when a template is set up on the
 * server; otherwise each one opens WhatsApp with the text ready (wa.me link).
 */
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  MessageCircle, Send, X, Loader2, CheckCircle2, Megaphone, Users, RefreshCw, ExternalLink, Info, Mail
} from 'lucide-react';
import { messagingModel, openWhatsApp } from '../models/messagingModel';
import { batchModel } from '../models/batchModel';
import { useAuth } from '../context/AuthContext';

const inr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');
const ago = (d) => {
  if (!d) return '';
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
};

const STATUS_CHIP = {
  sent: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  dry_run: 'bg-slate-100 text-slate-600 border-slate-200',
  link: 'bg-blue-50 text-blue-700 border-blue-200',
  failed: 'bg-rose-50 text-rose-700 border-rose-200',
  skipped: 'bg-amber-50 text-amber-700 border-amber-200'
};
const STATUS_LABEL = { sent: 'Sent', dry_run: 'Test (not sent)', link: 'WhatsApp link', failed: 'Failed', skipped: 'Skipped' };
const EMAIL_KIND_LABEL = { welcome: 'Admission welcome', fee_receipt: 'Fee receipt' };

/** One line explaining how messages will go out */
export function ChannelNote({ status, kind }) {
  if (!status) return null;
  const mode = status[kind];
  if (mode === 'cloud' && status.realSend) {
    return <div className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Sent automatically from the office WhatsApp number (Cloud API).</div>;
  }
  if (mode === 'cloud') {
    return <div className="text-[11px] font-semibold text-slate-600 flex items-center gap-1"><Info className="w-3.5 h-3.5" /> Test server: messages are only logged, nothing is sent.</div>;
  }
  return <div className="text-[11px] font-semibold text-blue-700 flex items-center gap-1"><Info className="w-3.5 h-3.5" /> No WhatsApp template set up on the server: each message opens WhatsApp with the text ready; press send there.</div>;
}

// ==========================================
// WELCOME BUTTON (admission panel)
// ==========================================
export function WelcomeButton({ admissionId, className = '' }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const send = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await messagingModel.welcome(admissionId);
      if (r.data?.link && r.data.status === 'link') openWhatsApp(r.data.link);
      setMsg({ ok: true, text: r.message });
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    }
    setBusy(false);
  };
  return (
    <div className="space-y-1">
      <button onClick={send} disabled={busy} className={`px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${className}`}>
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MessageCircle className="w-3.5 h-3.5" />} WhatsApp welcome + login info
      </button>
      {msg && <div className={`text-[11px] font-semibold ${msg.ok ? 'text-emerald-700' : 'text-rose-700'}`}>{msg.text}</div>}
    </div>
  );
}

// ==========================================
// FEE REMINDERS
// ==========================================
export function FeeRemindersModal({ onClose }) {
  const [rows, setRows] = useState(null);
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [links, setLinks] = useState([]);

  const load = async () => {
    setError('');
    try {
      const r = await messagingModel.feeReminders();
      setRows(r.data);
      setStatus(r.status);
      setPicked(new Set(r.data.filter((d) => !d.recent).map((d) => String(d.admissionId))));
    } catch (e) { setError(e.message); }
  };
  useEffect(() => { load(); }, []);

  const toggle = (id) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const send = async () => {
    if (!picked.size) return;
    setBusy(true);
    setResult(null);
    try {
      const r = await messagingModel.sendFeeReminders([...picked]);
      setResult({ ok: true, text: r.message });
      setLinks(r.data.filter((x) => x.status === 'link' && x.link));
      load();
    } catch (e) { setResult({ ok: false, text: e.message }); }
    setBusy(false);
  };

  return createPortal(
    <div className="fixed inset-0 z-[80] bg-slate-900/50 flex items-center justify-center p-3" onClick={onClose}>
      <div className="bg-white rounded-3xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-black text-slate-900 flex items-center gap-2"><MessageCircle className="w-5 h-5 text-emerald-600" /> Fee reminders on WhatsApp</h2>
            <p className="text-[11px] font-semibold text-slate-500">Students with fee overdue or due in the next 3 days. Already reminded in the last 3 days are unticked.</p>
            <ChannelNote status={status} kind="fee_reminder" />
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer" aria-label="Close"><X className="w-4 h-4" /></button>
        </div>

        <div className="flex-1 overflow-auto">
          {error && <div className="m-5 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">{error}</div>}
          {!rows && !error && <div className="p-10 text-center text-xs font-bold text-slate-400">Loading…</div>}
          {rows && rows.length === 0 && (
            <div className="p-10 text-center flex flex-col items-center gap-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-500" />
              <div className="text-sm font-black text-slate-900">No fee is overdue or due soon</div>
            </div>
          )}
          {rows && rows.length > 0 && (
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-slate-50">
                <tr className="text-left text-[11px] font-extrabold text-slate-600">
                  <th className="px-4 py-2 w-8">
                    <input type="checkbox" checked={picked.size === rows.length} onChange={(e) => setPicked(e.target.checked ? new Set(rows.map((d) => String(d.admissionId))) : new Set())} />
                  </th>
                  <th className="px-2 py-2">Student</th>
                  <th className="px-2 py-2 text-right">Amount</th>
                  <th className="px-2 py-2">Due</th>
                  <th className="px-2 py-2">Last reminder</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((d) => {
                  const id = String(d.admissionId);
                  return (
                    <tr key={id} className="hover:bg-slate-50/70 cursor-pointer" onClick={() => toggle(id)}>
                      <td className="px-4 py-2.5"><input type="checkbox" checked={picked.has(id)} onChange={() => toggle(id)} onClick={(e) => e.stopPropagation()} /></td>
                      <td className="px-2 py-2.5">
                        <div className="font-bold text-slate-900">{d.studentName}</div>
                        <div className="text-[10px] text-slate-500">{d.studentId} · {d.courseName}</div>
                      </td>
                      <td className="px-2 py-2.5 text-right font-black text-slate-900">{inr(d.overdue > 0 ? d.overdue : d.nextDueAmount || d.balance)}</td>
                      <td className="px-2 py-2.5">
                        {d.overdue > 0
                          ? <span className="px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-black">Overdue</span>
                          : <span className="text-slate-600 font-semibold">{fmt(d.nextDueDate)}</span>}
                      </td>
                      <td className="px-2 py-2.5 text-[11px] text-slate-500">{d.lastReminderAt ? `${ago(d.lastReminderAt)} (${d.remindersSent})` : 'Never'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {links.length > 0 && (
          <div className="px-5 py-3 border-t border-slate-100 bg-blue-50/50 space-y-1.5 max-h-40 overflow-auto">
            <div className="text-[11px] font-black text-blue-900">Open each one and press send in WhatsApp:</div>
            <div className="flex flex-wrap gap-1.5">
              {links.map((l, i) => (
                <button key={i} onClick={() => openWhatsApp(l.link)} className="px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-blue-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-blue-100">
                  {l.name} <ExternalLink className="w-3 h-3" />
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="p-4 border-t border-slate-100 flex items-center justify-between gap-3">
          <div className={`text-xs font-bold ${result ? (result.ok ? 'text-emerald-700' : 'text-rose-700') : 'text-slate-500'}`}>
            {result ? result.text : `${picked.size} selected`}
          </div>
          <button onClick={send} disabled={busy || !picked.size}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-extrabold text-xs flex items-center gap-1.5 cursor-pointer">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send {picked.size || ''} reminder{picked.size === 1 ? '' : 's'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ==========================================
// STUDENT EMAILS LOG (admission welcome + fee receipt)
// ==========================================
export function EmailLogPanel() {
  const [log, setLog] = useState(null);
  const [error, setError] = useState('');

  const load = () => {
    setError('');
    messagingModel.log({ kind: 'welcome,fee_receipt', limit: 100 })
      .then((rows) => setLog(rows.filter((m) => m.channel === 'email')))
      .catch((e) => setError(e.message));
  };
  useEffect(() => { load(); }, []);

  return (
    <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5"><Mail className="w-4 h-4 text-blue-600" /> Student emails</h3>
          <p className="text-[11px] font-semibold text-slate-500 mt-0.5">Admission welcome and fee receipt emails sent to students.</p>
        </div>
        <button onClick={load} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer" title="Refresh"><RefreshCw className="w-4 h-4 text-slate-500" /></button>
      </div>
      {error && <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">{error}</div>}
      {!log && !error && <div className="text-xs font-semibold text-slate-400 py-3">Loading…</div>}
      {log && log.length === 0 && <div className="text-xs font-semibold text-slate-400 py-3">No emails sent yet.</div>}
      {log && log.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="text-left text-[11px] font-extrabold text-slate-500 border-b border-slate-200"><th className="py-2 pr-3">When</th><th className="py-2 pr-3">Student</th><th className="py-2 pr-3">Email</th><th className="py-2 pr-3">Type</th><th className="py-2 pr-3">Status</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {log.map((m) => (
                <tr key={m.id}>
                  <td className="py-2 pr-3 text-slate-500 whitespace-nowrap">{ago(m.at)}</td>
                  <td className="py-2 pr-3 font-semibold text-slate-800 whitespace-nowrap">{m.name}</td>
                  <td className="py-2 pr-3 text-slate-600 font-mono text-[11px]">{m.email || '—'}</td>
                  <td className="py-2 pr-3 text-slate-700 font-bold whitespace-nowrap">{EMAIL_KIND_LABEL[m.kind] || m.kind}</td>
                  <td className="py-2 pr-3"><span className={`px-2 py-0.5 rounded-full border text-[10px] font-black ${STATUS_CHIP[m.status] || STATUS_CHIP.link}`} title={m.error || ''}>{STATUS_LABEL[m.status] || m.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ==========================================
// BROADCAST + LOG
// ==========================================
const LEAD_STATUSES = ['', 'New', 'Contacted', 'In Progress', 'Enrolled'];
const STUDENT_STATUSES = ['', 'registered', 'admitted', 'active', 'completed', 'dropped'];
const inputCls = 'w-full p-2.5 rounded-xl border border-slate-200 text-xs font-medium focus:outline-none focus:border-blue-500 bg-white';

export function BroadcastView() {
  const { can } = useAuth();
  const [tab, setTab] = useState('broadcast');
  const canLeads = can('leads', 'view');
  const canStudents = can('students', 'view');
  const [audience, setAudience] = useState(canLeads ? 'leads' : 'students');
  const [filters, setFilters] = useState({});
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [batches, setBatches] = useState([]);
  const [log, setLog] = useState([]);
  const [status, setStatus] = useState(null);
  const [confirming, setConfirming] = useState(false);

  const canSend = can(audience === 'students' ? 'students' : 'leads', 'edit');
  const loadLog = () => messagingModel.log({ kind: 'broadcast', limit: 50 }).then(setLog).catch(() => {});

  useEffect(() => {
    messagingModel.status().then(setStatus).catch(() => {});
    loadLog();
    if (canStudents) batchModel.list({ status: 'running', limit: 200 }).then((r) => setBatches(r.data || [])).catch(() => {});
  }, [canStudents]);

  // live recipient count
  useEffect(() => {
    let alive = true;
    setPreview(null);
    const t = setTimeout(() => {
      messagingModel.previewBroadcast(audience, filters).then((p) => alive && setPreview(p)).catch((e) => alive && setPreview({ error: e.message }));
    }, 400);
    return () => { alive = false; clearTimeout(t); };
  }, [audience, filters]);

  const setF = (k) => (e) => { setResult(null); setFilters((f) => ({ ...f, [k]: e.target.value })); };

  // A native window.confirm() never shows in an embedded/preview browser context (it
  // gets auto-answered "Cancel" with no visible error), which silently swallowed every
  // broadcast — the button looked like it did nothing. An in-page modal has no such
  // dependency on the host browser chrome, so it works the same everywhere.
  const send = async () => {
    setConfirming(false);
    if (!preview?.count) return;
    setBusy(true);
    setResult(null);
    try {
      const r = await messagingModel.sendBroadcast(audience, filters, message);
      setResult({ ok: true, text: r.message, rows: r.data.results });
      loadLog();
    } catch (e) { setResult({ ok: false, text: e.message }); }
    setBusy(false);
  };

  const sample = message.replace(/\{\{\s*name\s*\}\}/gi, preview?.sample?.[0]?.name?.split(' ')[0] || 'Rahul');
  const linkRows = (result?.rows || []).filter((r) => r.status === 'link' && r.link);

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-1">
        <h1 className="text-xl font-black text-slate-900 flex items-center gap-2"><Megaphone className="w-5 h-5 text-emerald-600" /> WhatsApp broadcast</h1>
        <p className="text-xs font-semibold text-slate-500">Send one message to a list of leads or students: new batch, holiday, offer, exam date.</p>
        <ChannelNote status={status} kind="broadcast" />
      </div>

      <div className="flex gap-2">
        <button onClick={() => setTab('broadcast')} className={`px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer flex items-center gap-1.5 ${tab === 'broadcast' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-slate-200 text-slate-700'}`}><Megaphone className="w-3.5 h-3.5" /> Broadcast</button>
        <button onClick={() => setTab('emails')} className={`px-4 py-2 rounded-xl border text-xs font-bold cursor-pointer flex items-center gap-1.5 ${tab === 'emails' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-slate-200 text-slate-700'}`}><Mail className="w-3.5 h-3.5" /> Student emails</button>
      </div>

      {tab === 'emails' && <EmailLogPanel />}

      {tab === 'broadcast' && <>
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-5">
        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-4 text-xs">
          <div>
            <div className="font-bold text-slate-700 mb-1.5">Send to</div>
            <div className="flex gap-2">
              {canLeads && <button onClick={() => { setAudience('leads'); setFilters({}); }} className={`px-4 py-2 rounded-xl border font-bold cursor-pointer ${audience === 'leads' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-slate-200 text-slate-700'}`}>Leads</button>}
              {canStudents && <button onClick={() => { setAudience('students'); setFilters({}); }} className={`px-4 py-2 rounded-xl border font-bold cursor-pointer ${audience === 'students' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white border-slate-200 text-slate-700'}`}>Students</button>}
            </div>
          </div>

          {audience === 'leads' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <label className="font-bold text-slate-600">Status<select value={filters.status || ''} onChange={setF('status')} className={`${inputCls} mt-1`}>{LEAD_STATUSES.map((s) => <option key={s} value={s}>{s || 'Any'}</option>)}</select></label>
              <label className="font-bold text-slate-600">Course has<input value={filters.course || ''} onChange={setF('course')} placeholder="e.g. Python" className={`${inputCls} mt-1`} /></label>
              <label className="font-bold text-slate-600">City<input value={filters.city || ''} onChange={setF('city')} placeholder="e.g. Ayodhya" className={`${inputCls} mt-1`} /></label>
              <label className="font-bold text-slate-600">From<input type="date" value={filters.from || ''} onChange={setF('from')} className={`${inputCls} mt-1`} /></label>
              <label className="font-bold text-slate-600">To<input type="date" value={filters.to || ''} onChange={setF('to')} className={`${inputCls} mt-1`} /></label>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <label className="font-bold text-slate-600">Status<select value={filters.status || ''} onChange={setF('status')} className={`${inputCls} mt-1`}>{STUDENT_STATUSES.map((s) => <option key={s} value={s}>{s || 'Any'}</option>)}</select></label>
              <label className="font-bold text-slate-600">Batch<select value={filters.batchId || ''} onChange={setF('batchId')} className={`${inputCls} mt-1`}><option value="">Any</option>{batches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}</select></label>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-bold text-slate-700">Message</label>
              <span className="text-[10px] font-mono text-slate-400">{message.length} / 900</span>
            </div>
            <textarea rows={5} maxLength={900} value={message} onChange={(e) => { setResult(null); setMessage(e.target.value); }}
              placeholder={'e.g. {{name}}, new Python batch starts Monday 10 AM. Reply to book your seat.'}
              className="w-full p-3 rounded-2xl border border-slate-200 focus:outline-none focus:border-blue-500" />
            <p className="text-[10px] text-slate-400 mt-1">Write {'{{name}}'} to put each person's first name. “Namaste …” and “- Code Guru” are added around it.</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button onClick={() => setConfirming(true)} disabled={busy || !canSend || !preview?.count || message.trim().length < 5}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-extrabold text-xs flex items-center gap-1.5 cursor-pointer">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send to {preview?.count ?? '…'}
            </button>
            {!canSend && <span className="text-[11px] font-bold text-slate-500">You can view this list but not message it.</span>}
            {result && <span className={`text-xs font-bold ${result.ok ? 'text-emerald-700' : 'text-rose-700'}`}>{result.text}</span>}
          </div>

          {linkRows.length > 0 && (
            <div className="p-3 rounded-2xl bg-blue-50 border border-blue-100 space-y-1.5">
              <div className="text-[11px] font-black text-blue-900">Open each one and press send in WhatsApp ({linkRows.length}):</div>
              <div className="flex flex-wrap gap-1.5 max-h-48 overflow-auto">
                {linkRows.map((l, i) => (
                  <button key={i} onClick={() => openWhatsApp(l.link)} className="px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-blue-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-blue-100">
                    {l.name} <ExternalLink className="w-3 h-3" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-5">
          <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-2xs space-y-3 text-xs">
            <div className="font-black text-slate-900 flex items-center gap-1.5"><Users className="w-4 h-4 text-blue-600" /> Who gets it</div>
            {!preview && <div className="text-slate-400 font-semibold flex items-center gap-1"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Counting…</div>}
            {preview?.error && <div className="text-rose-700 font-bold">{preview.error}</div>}
            {preview && !preview.error && (
              <>
                <div className="text-2xl font-black text-slate-900">{preview.count}<span className="text-xs font-semibold text-slate-500"> people</span></div>
                {preview.tooMany && <div className="text-[11px] font-bold text-amber-700">More than {preview.max} match. Narrow the filters to send.</div>}
                {preview.withoutPhone > 0 && <div className="text-[11px] text-slate-500">{preview.withoutPhone} skipped (no mobile number or repeated number)</div>}
                <ul className="space-y-1">
                  {preview.sample.map((s, i) => <li key={i} className="flex justify-between text-[11px]"><span className="font-semibold text-slate-700 truncate">{s.name}</span><span className="font-mono text-slate-400">{s.phone}</span></li>)}
                </ul>
              </>
            )}
          </div>
          <div className="bg-[#e7ffdb] p-4 rounded-3xl border border-emerald-100 text-xs">
            <div className="text-[10px] font-black text-emerald-900 mb-1">Preview</div>
            <div className="bg-white rounded-2xl p-3 shadow-sm whitespace-pre-wrap text-slate-800">{`Namaste ${preview?.sample?.[0]?.name?.split(' ')[0] || 'Rahul'},\n${sample || '…'}\n\n- Code Guru`}</div>
          </div>
        </div>
      </div>

      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black text-slate-900">Recent broadcast messages</h3>
          <button onClick={loadLog} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer" title="Refresh"><RefreshCw className="w-4 h-4 text-slate-500" /></button>
        </div>
        {log.length === 0 ? <div className="text-xs font-semibold text-slate-400 py-3">Nothing sent yet.</div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="text-left text-[11px] font-extrabold text-slate-500 border-b border-slate-200"><th className="py-2 pr-3">When</th><th className="py-2 pr-3">To</th><th className="py-2 pr-3">Message</th><th className="py-2 pr-3">Status</th><th className="py-2 pr-3">By</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {log.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2 pr-3 text-slate-500 whitespace-nowrap">{ago(m.at)}</td>
                    <td className="py-2 pr-3 font-semibold text-slate-800 whitespace-nowrap">{m.name} <span className="font-mono text-[10px] text-slate-400">{m.phone}</span></td>
                    <td className="py-2 pr-3 text-slate-600 max-w-xs truncate" title={m.text}>{m.text.replace(/\n/g, ' ')}</td>
                    <td className="py-2 pr-3"><span className={`px-2 py-0.5 rounded-full border text-[10px] font-black ${STATUS_CHIP[m.status] || STATUS_CHIP.link}`} title={m.error || ''}>{STATUS_LABEL[m.status] || m.status}</span></td>
                    <td className="py-2 pr-3 text-slate-500">{m.byName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </>}

      {confirming && createPortal(
        <div className="fixed inset-0 z-[80] bg-slate-900/50 flex items-center justify-center p-3" onClick={() => setConfirming(false)}>
          <div className="bg-white rounded-3xl w-full max-w-sm p-5 shadow-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-emerald-50 flex items-center justify-center shrink-0"><Send className="w-4.5 h-4.5 text-emerald-600" /></div>
              <div className="space-y-1">
                <h3 className="text-sm font-black text-slate-900">Send this broadcast?</h3>
                <p className="text-xs font-semibold text-slate-500">To {preview?.count} {audience === 'students' ? 'students' : 'leads'}. This can't be undone.</p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setConfirming(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer hover:bg-slate-50">Cancel</button>
              <button onClick={send} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">Yes, send</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

// small helper so other screens can open the reminders modal
export function FeeRemindersButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} className="px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer">
        <MessageCircle className="w-4 h-4" /> Fee reminders
      </button>
      {open && <FeeRemindersModal onClose={() => setOpen(false)} />}
    </>
  );
}
