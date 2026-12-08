/**
 * ============================================================================
 * VIEWS: CERTIFICATES (CertificateViews.jsx)
 * ============================================================================
 * Portal plan section 10.
 *   Ready to issue → approved admissions with eligibility badges
 *                    (attendance ≥ 75%, fee cleared, not already issued)
 *   Issued         → search, print (A4 landscape), revoke
 * Only the owner can issue a certificate that fails a rule, with a note.
 * The backend enforces every rule; this screen only hides what the
 * logged-in staff member cannot do.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award, Search, RefreshCw, X, Printer, Ban, BadgeCheck, AlertTriangle, Copy, FileCheck2, ShieldAlert,
  Inbox, Check, XCircle, Clock
} from 'lucide-react';
import { certificateModel, VERIFY_BASE } from '../models/certificateModel';
import { useAuth } from '../context/AuthContext';
import QRCode from 'qrcode';

const MIN_PCT = 75;

const inputCls = 'mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:border-indigo-500';
const btnPrimary = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer';
const btnGhost = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold disabled:opacity-50 cursor-pointer';
const btnSmall = 'flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-black disabled:opacity-50 cursor-pointer';
const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs';

const istToday = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }) : '—');
const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const verifyUrl = (certNo) => `${VERIFY_BASE}/${encodeURIComponent(certNo)}`;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function Field({ label, children, hint }) {
  return (
    <label className="block">
      <span className="text-[11px] font-bold text-slate-500">{label}</span>
      {children}
      {hint && <span className="block mt-1 text-[10px] font-semibold text-slate-400">{hint}</span>}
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

function Modal({ title, onClose, children }) {
  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" onMouseDown={onClose}>
      <div className={`${card} w-full max-w-lg max-h-[90vh] overflow-y-auto p-5`} onMouseDown={(e) => e.stopPropagation()}>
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

function Empty({ icon: Icon = Award, text }) {
  return (
    <div className="py-12 flex flex-col items-center gap-2 text-slate-400">
      <Icon className="w-8 h-8" />
      <span className="text-xs font-bold">{text}</span>
    </div>
  );
}

const Loading = () => <div className="py-10 text-center text-xs font-bold text-slate-400">Loading…</div>;

function Badge({ ok, children, warn }) {
  const cls = ok ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : warn ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-rose-50 text-rose-700 border-rose-200';
  return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-black ${cls}`}>{children}</span>;
}

// ---------------------------------------------------------------------------
// PRINT (A4 landscape in a new window)
// ---------------------------------------------------------------------------
const fmtDateNumeric = (d) => {
  if (!d) return '—';
  const dt = new Date(d);
  return `${String(dt.getDate()).padStart(2, '0')}-${String(dt.getMonth() + 1).padStart(2, '0')}-${dt.getFullYear()}`;
};

const flourishSvg = `<svg viewBox="0 0 100 100"><path d="M3 46 L3 3 L46 3" fill="none" stroke="#C9A13B" stroke-width="2.4"/><path d="M3 60 L3 3 L60 3" fill="none" stroke="#C9A13B" stroke-width="1"/><circle cx="3" cy="3" r="3.4" fill="#C9A13B"/><path d="M16 16 C 30 10 16 32 28 30 C 34 29 30 20 20 18" fill="none" stroke="#C9A13B" stroke-width="1.3"/><path d="M34 3 C 46 3 52 9 50 18" fill="none" stroke="#C9A13B" stroke-width="1"/><path d="M3 34 C 3 46 9 52 18 50" fill="none" stroke="#C9A13B" stroke-width="1"/><circle cx="24" cy="24" r="2" fill="#C9A13B" opacity=".6"/></svg>`;

async function printCertificate(c) {
  const win = window.open('', '_blank', 'width=1200,height=850'); // opened first so the pop-up is not blocked
  if (!win) { window.alert('Allow pop-ups for this site to print the certificate.'); return; }
  const url = c.verifyUrl || verifyUrl(c.certNo);
  // QR made in the browser (no outside QR service): scanning opens the public verify page
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 220, errorCorrectionLevel: 'M' }).catch(() => '');
  const location = c.branch?.city || c.branchCode || '';
  const months = c.durationMonths || 3;
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(c.certNo)}</title>
<style>
@page { size: A4 landscape; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: Georgia, 'Times New Roman', serif; color: #14213D; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: 297mm; height: 210mm; padding: 10mm; }
.frame { width: 100%; height: 100%; border: 2mm solid #0F1E3D; outline: 0.8mm solid #C9A13B; outline-offset: -5mm; padding: 10mm 16mm 8mm; display: flex; flex-direction: column; align-items: center; text-align: center; position: relative; background: #FFFEFB; }
.corner { position: absolute; width: 26mm; height: 26mm; opacity: .9; }
.corner svg { width: 100%; height: 100%; }
.tl { top: 4mm; left: 4mm; }
.tr { top: 4mm; right: 4mm; transform: scaleX(-1); }
.bl { bottom: 4mm; left: 4mm; transform: scaleY(-1); }
.br { bottom: 4mm; right: 4mm; transform: scale(-1, -1); }
.certno { font-family: Arial, sans-serif; font-size: 11px; font-weight: 700; color: #0F1E3D; margin-top: 2mm; letter-spacing: .5px; }
h1 { margin: 5mm 0 0; font-size: 40px; letter-spacing: 6px; color: #0F1E3D; text-transform: uppercase; font-weight: 400; }
.h2 { font-size: 15px; letter-spacing: 2px; color: #4B5070; text-transform: uppercase; margin-top: 1mm; }
.sub { font-size: 14px; color: #4B5070; margin-top: 6mm; }
.name { margin: 4mm 0 1mm; font-family: 'Brush Script MT', 'Segoe Script', cursive; font-size: 46px; font-weight: 400; color: #1E2A52; border-bottom: 1px solid #C9A13B; padding: 0 14mm 2mm; }
.body { max-width: 190mm; font-size: 13.5px; line-height: 1.85; color: #28304A; margin-top: 5mm; }
.body b { color: #0F1E3D; }
.foot { margin-top: auto; width: 100%; display: grid; grid-template-columns: 1fr 1.3fr 1fr 1.2fr; align-items: end; gap: 6mm; font-family: Arial, sans-serif; }
.stamp { width: 24mm; height: 24mm; border-radius: 50%; margin: 0 auto; position: relative; display: flex; align-items: center; justify-content: center; transform: rotate(-7deg); }
.stamp .ring1 { position: absolute; inset: 0; border-radius: 50%; border: 1.4px solid #1E3A7A; }
.stamp .ring2 { position: absolute; inset: 2.2mm; border-radius: 50%; border: 1px dashed #1E3A7A; }
.stamp span { font-size: 7.5px; font-weight: 800; letter-spacing: 1px; text-align: center; color: #1E3A7A; line-height: 1.35; }
.sign { text-align: center; }
.sign .scribble { font-family: 'Brush Script MT', 'Segoe Script', cursive; font-size: 22px; color: #1E2A52; line-height: 1; margin-bottom: 1mm; }
.sign .line { border-top: 1px solid #14213D; margin: 0 4mm 4px; padding-top: 4px; font-weight: 700; font-size: 12px; color: #14213D; }
.sign .role { font-size: 10px; color: #4B5070; }
.seal { width: 22mm; height: 22mm; margin: 0 auto; position: relative; }
.seal .coin { width: 20mm; height: 20mm; border-radius: 50%; margin: 0 auto; background: repeating-conic-gradient(from 0deg, #F6D776 0deg 9deg, #C9A13B 9deg 18deg); border: 0.5px solid #8a6a1a; display: flex; align-items: center; justify-content: center; }
.seal .coin .inner { width: 13mm; height: 13mm; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #F6D776, #C9A13B 70%); border: 0.6px solid #8a6a1a; display: flex; align-items: center; justify-content: center; color: #6b4f0c; font-size: 11px; }
.seal .tails { position: absolute; bottom: -9mm; left: 50%; transform: translateX(-50%); width: 14mm; display: flex; justify-content: space-between; }
.seal .tails i { width: 5mm; height: 11mm; background: #C9A13B; clip-path: polygon(0 0, 100% 0, 100% 75%, 50% 100%, 0 75%); display: block; }
.meta { text-align: right; font-size: 11px; color: #28304A; }
.meta .qr { width: 16mm; height: 16mm; float: right; margin-left: 3mm; }
.revoked { position: absolute; top: 45%; left: 50%; transform: translate(-50%, -50%) rotate(-18deg); font-size: 90px; color: rgba(185, 28, 28, .25); font-family: Arial, sans-serif; font-weight: 900; letter-spacing: 8px; z-index: 5; }
.bar { font-family: Arial, sans-serif; padding: 10px; text-align: center; background: #F4F5FA; }
@media print { .bar { display: none; } }
</style></head><body>
<div class="bar"><button onclick="window.print()" style="padding:8px 18px;font-weight:700;cursor:pointer">Print</button></div>
<div class="page"><div class="frame">
${c.status === 'revoked' ? '<div class="revoked">REVOKED</div>' : ''}
<div class="corner tl">${flourishSvg}</div>
<div class="corner tr">${flourishSvg}</div>
<div class="corner bl">${flourishSvg}</div>
<div class="corner br">${flourishSvg}</div>
<h1>Certificate</h1>
<div class="h2">of Internship Completion</div>
<div class="certno">Certificate No: ${esc(c.certNo)}</div>
<div class="sub">This is to certify that</div>
<div class="name">${esc(c.studentName)}</div>
<div class="body">
has successfully completed their <b>${months}-month internship</b> in the domain of <b>${esc(c.courseName)}</b><br>
at <b>Bijli Wala Aya, a service brand of UKVK Services Technologies Pvt. Ltd.</b>
<br><br>
During this period, they demonstrated dedication, a willingness to learn, and contributed effectively to the tasks assigned.
Their performance was satisfactory, and they showed good potential in understanding the basics of <b>${esc(c.courseName)}</b>
with hands-on experience in modern technologies.
</div>
<div class="foot">
<div class="stamp"><div class="ring1"></div><div class="ring2"></div><span>BIJLI<br>WALA<br>AYA</span></div>
<div class="sign"><div class="scribble">Kishan Pandey</div><div class="line">Kishan Pandey</div><div class="role">Authorized Signatory</div></div>
<div class="seal"><div class="coin"><div class="inner">★</div></div><div class="tails"><i></i><i></i></div></div>
<div class="meta">${qr ? `<img class="qr" src="${qr}" alt="Scan to verify">` : ''}${esc(fmtDateNumeric(c.issueDate))}<br>${esc(location)}</div>
</div>
</div></div>
</body></html>`);
  win.document.close();
  win.focus();
}

// ---------------------------------------------------------------------------
// ISSUE MODAL
// ---------------------------------------------------------------------------
function IssueModal({ row, isOwner, onClose, onIssued }) {
  const [grade, setGrade] = useState('A');
  const [issueDate, setIssueDate] = useState(istToday());
  const [overrideNote, setOverrideNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const [check, setCheck] = useState(null);

  useEffect(() => {
    let alive = true;
    certificateModel.eligibility(row.admissionId)
      .then((r) => { if (alive) setCheck(r); })
      .catch((e) => { if (alive) setMsg({ type: 'error', text: e.message }); });
    return () => { alive = false; };
  }, [row.admissionId]);

  const info = check || row;
  const needsOverride = info && !info.eligible;

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await certificateModel.issue({
        admissionId: row.admissionId,
        grade: grade.trim(),
        issueDate,
        ...(needsOverride ? { overrideNote: overrideNote.trim() } : {})
      });
      onIssued(res.data, res.message);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Issue certificate · ${row.studentName}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-[11px] font-semibold text-slate-600 dark:text-slate-300 space-y-1">
          <div><b className="text-slate-800 dark:text-white">{row.courseName}</b> · {row.batchCode || 'no batch'} · {row.admissionNo}</div>
          <div className="flex flex-wrap gap-1.5">
            <Badge ok={info.attendance?.percent >= MIN_PCT}>Attendance {info.attendance?.percent ?? 0}%</Badge>
            <Badge ok={info.fee?.cleared}>{info.fee?.isFree ? 'Free course' : info.fee?.cleared ? 'Fee paid' : `Due ${rupees(info.fee?.due)}`}</Badge>
          </div>
        </div>
        {needsOverride && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-900 space-y-1">
            <div className="flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" />Not eligible</div>
            <ul className="list-disc pl-5 font-semibold">{(info.reasons || []).map((r) => <li key={r}>{r}</li>)}</ul>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Grade">
            <input className={inputCls} value={grade} maxLength={20} onChange={(e) => setGrade(e.target.value)} placeholder="A+, A, B…" />
          </Field>
          <Field label="Issue date">
            <input type="date" className={inputCls} value={issueDate} max={istToday()} onChange={(e) => setIssueDate(e.target.value)} required />
          </Field>
        </div>
        {needsOverride && isOwner && (
          <Field label="Override note (owner only)" hint="Why is this certificate issued despite the rules? Saved in the audit log.">
            <textarea className={`${inputCls} min-h-[70px]`} value={overrideNote} maxLength={300} onChange={(e) => setOverrideNote(e.target.value)} required minLength={5} />
          </Field>
        )}
        {needsOverride && !isOwner && (
          <div className="text-[11px] font-bold text-rose-700">Only the owner can issue a certificate that fails these rules.</div>
        )}
        <Notice msg={msg} />
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button type="submit" className={btnPrimary} disabled={saving || !check || (needsOverride && !isOwner) || Boolean(info.existingCertNo)}>
            <Award className="w-3.5 h-3.5" />{saving ? 'Issuing…' : needsOverride ? 'Issue with override' : 'Issue certificate'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function RevokeModal({ cert, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await certificateModel.revoke(cert.id, reason.trim());
      onDone(res.message);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal title={`Revoke ${cert.certNo}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-[11px] font-semibold text-slate-500">
          The public verify page will show this certificate as <b className="text-rose-700">revoked</b>. This cannot be undone; issue a new certificate if needed.
        </p>
        <Field label="Reason">
          <textarea className={`${inputCls} min-h-[70px]`} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} required minLength={3} placeholder="e.g. Name spelling wrong" />
        </Field>
        <Notice msg={msg} />
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button type="submit" className="flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer" disabled={saving}>
            <Ban className="w-3.5 h-3.5" />{saving ? 'Revoking…' : 'Revoke'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// READY TO ISSUE
// ---------------------------------------------------------------------------
function ReadyTab({ onIssued }) {
  const { can, user } = useAuth();
  const isOwner = Boolean(user?.access?.isOwner);
  const canAdd = can('certificates', 'add');
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [onlyEligible, setOnlyEligible] = useState(false);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [issuing, setIssuing] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await certificateModel.ready(query);
      setRows(res.data || []);
    } catch (e) {
      setRows([]);
      setMsg({ type: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => { load(); }, [load]);

  const shown = onlyEligible ? rows.filter((r) => r.eligible) : rows;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <form className="relative flex-1 min-w-[220px]" onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); }}>
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:border-indigo-500" placeholder="Search name, Code Guru ID, admission no, course — press Enter" value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
        <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 cursor-pointer">
          <input type="checkbox" checked={onlyEligible} onChange={(e) => setOnlyEligible(e.target.checked)} />Eligible only
        </label>
        <button className={btnGhost} onClick={load} disabled={loading}><RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />Refresh</button>
      </div>
      <Notice msg={msg} />
      <div className={`${card} overflow-hidden`}>
        {loading ? <Loading /> : !shown.length ? (
          <Empty icon={FileCheck2} text={rows.length ? 'No eligible admissions right now.' : 'No approved admissions in your branch.'} />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {shown.map((r) => (
              <div key={r.admissionId} className="px-4 py-3 grid grid-cols-1 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.4fr)_auto] gap-3 items-center">
                <div className="min-w-0">
                  <div className="text-xs font-black text-slate-800 dark:text-white truncate">{r.studentName} <span className="text-slate-400 font-bold">{r.studentId}</span></div>
                  <div className="text-[10px] font-bold text-slate-500 truncate">{r.courseName} · {r.batchCode || 'no batch'} · {r.admissionNo} · {r.branchCode}</div>
                </div>
                <div className="flex flex-wrap gap-1.5 items-center">
                  <Badge ok={r.attendance.percent >= MIN_PCT}>
                    Attendance {r.attendance.counted ? `${r.attendance.percent}%` : '—'}
                  </Badge>
                  <Badge ok={r.fee.cleared}>{r.fee.isFree ? 'Free course' : r.fee.cleared ? 'Fee paid' : `Due ${rupees(r.fee.due)}`}</Badge>
                  {r.existingCertNo
                    ? <Badge ok warn><BadgeCheck className="w-3 h-3" />Issued {r.existingCertNo}</Badge>
                    : r.eligible ? <Badge ok><BadgeCheck className="w-3 h-3" />Eligible</Badge> : <Badge><ShieldAlert className="w-3 h-3" />Not eligible</Badge>}
                </div>
                <div className="flex justify-end">
                  {canAdd && !r.existingCertNo && (r.eligible || isOwner) && (
                    <button className={r.eligible ? btnPrimary : btnGhost} onClick={() => setIssuing(r)}>
                      <Award className="w-3.5 h-3.5" />{r.eligible ? 'Issue' : 'Override'}
                    </button>
                  )}
                </div>
                {!r.eligible && !r.existingCertNo && r.reasons?.length > 0 && (
                  <div className="lg:col-span-3 text-[10px] font-semibold text-slate-500">{r.reasons.join(' · ')}</div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {issuing && (
        <IssueModal
          row={issuing}
          isOwner={isOwner}
          onClose={() => setIssuing(null)}
          onIssued={(cert, message) => {
            setIssuing(null);
            setMsg({ type: 'ok', text: message });
            load();
            onIssued?.(cert);
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// ISSUED LIST
// ---------------------------------------------------------------------------
function IssuedTab({ refreshKey }) {
  const { can } = useAuth();
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [revoking, setRevoking] = useState(null);
  const [printing, setPrinting] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await certificateModel.list({ q: query, status, page });
      setRows(res.data || []);
      setTotal(res.total || 0);
    } catch (e) {
      setRows([]);
      setMsg({ type: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, [query, status, page]);

  useEffect(() => { load(); }, [load, refreshKey]);

  const print = async (c) => {
    setPrinting(c.id);
    try {
      printCertificate(await certificateModel.get(c.id));
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setPrinting('');
    }
  };
  const copyLink = async (c) => {
    try {
      await navigator.clipboard.writeText(c.verifyUrl || verifyUrl(c.certNo));
      setMsg({ type: 'ok', text: 'Verify link copied.' });
    } catch {
      setMsg({ type: 'error', text: c.verifyUrl || verifyUrl(c.certNo) });
    }
  };
  const pages = Math.max(1, Math.ceil(total / 50));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <form className="relative flex-1 min-w-[220px]" onSubmit={(e) => { e.preventDefault(); setPage(1); setQuery(q.trim()); }}>
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:border-indigo-500" placeholder="Search certificate no, name, ID, course, batch — press Enter" value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
        <select className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
          <option value="">All</option>
          <option value="issued">Issued</option>
          <option value="revoked">Revoked</option>
        </select>
        <button className={btnGhost} onClick={load} disabled={loading}><RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />Refresh</button>
      </div>
      <Notice msg={msg} />
      <div className={`${card} overflow-x-auto`}>
        {loading ? <Loading /> : !rows.length ? (
          <Empty icon={Award} text={query || status ? 'No certificates match.' : 'No certificates issued yet.'} />
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800">
                <th className="px-4 py-2.5">Certificate</th>
                <th className="px-3 py-2.5">Student</th>
                <th className="px-3 py-2.5">Course / batch</th>
                <th className="px-3 py-2.5">Issued</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-2.5">
                    <div className="font-black text-slate-800 dark:text-white">{c.certNo}</div>
                    <div className="text-[10px] font-bold text-slate-400">Grade {c.grade || '—'} · {c.attendancePct}% attendance</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-bold text-slate-700 dark:text-slate-200">{c.studentName}</div>
                    <div className="text-[10px] font-bold text-slate-400">{c.studentId}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-700 dark:text-slate-200">{c.courseName}</div>
                    <div className="text-[10px] font-bold text-slate-400">{c.batchCode || '—'} · {c.branchCode}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold">{fmtDate(c.issueDate)}</div>
                    <div className="text-[10px] font-bold text-slate-400">{c.issuedByName}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    {c.status === 'issued' ? <Badge ok>Issued</Badge> : <Badge>Revoked</Badge>}
                    {c.overrideNote && <div className="mt-1"><Badge warn>Override</Badge></div>}
                    {c.revokeReason && <div className="text-[10px] font-semibold text-slate-400 mt-1 max-w-[180px]">{c.revokeReason}</div>}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex justify-end gap-1.5">
                      <button className={`${btnSmall} border-slate-200 text-slate-700 hover:bg-slate-50`} onClick={() => copyLink(c)} title="Copy verify link"><Copy className="w-3.5 h-3.5" /></button>
                      <button className={`${btnSmall} border-indigo-200 text-indigo-700 hover:bg-indigo-50`} onClick={() => print(c)} disabled={printing === c.id}><Printer className="w-3.5 h-3.5" />Print</button>
                      {can('certificates', 'edit') && c.status === 'issued' && (
                        <button className={`${btnSmall} border-rose-200 text-rose-700 hover:bg-rose-50`} onClick={() => setRevoking(c)}><Ban className="w-3.5 h-3.5" />Revoke</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-[11px] font-bold text-slate-500">
          <button className={btnGhost} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span>Page {page} of {pages}</span>
          <button className={btnGhost} disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      )}
      {revoking && (
        <RevokeModal
          cert={revoking}
          onClose={() => setRevoking(null)}
          onDone={(message) => { setRevoking(null); setMsg({ type: 'ok', text: message }); load(); }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// APPROVE / REJECT A STUDENT'S REQUEST
// ---------------------------------------------------------------------------
function ApproveRequestModal({ row, isOwner, onClose, onApproved }) {
  const [grade, setGrade] = useState('A');
  const [issueDate, setIssueDate] = useState(istToday());
  const [overrideNote, setOverrideNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  const needsOverride = !row.eligible;

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await certificateModel.approveRequest(row.id, {
        grade: grade.trim(),
        issueDate,
        ...(needsOverride ? { overrideNote: overrideNote.trim() } : {})
      });
      onApproved(res.data, res.message);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={`Approve request · ${row.studentName}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-[11px] font-semibold text-slate-600 dark:text-slate-300 space-y-1">
          <div><b className="text-slate-800 dark:text-white">{row.courseName}</b> · {row.admissionNo} · {row.branchCode}</div>
          <div className="flex flex-wrap gap-1.5">
            <Badge ok={row.attendancePct >= MIN_PCT}>Attendance {row.attendancePct}%</Badge>
            <Badge ok={!row.feeDue}>{row.feeDue ? `Due ${rupees(row.feeDue)}` : 'Fee cleared'}</Badge>
          </div>
        </div>
        {needsOverride && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-900 space-y-1">
            <div className="flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" />Not eligible</div>
            <ul className="list-disc pl-5 font-semibold">{(row.reasons || []).map((r) => <li key={r}>{r}</li>)}</ul>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Grade">
            <input className={inputCls} value={grade} maxLength={20} onChange={(e) => setGrade(e.target.value)} placeholder="A+, A, B…" />
          </Field>
          <Field label="Issue date">
            <input type="date" className={inputCls} value={issueDate} max={istToday()} onChange={(e) => setIssueDate(e.target.value)} required />
          </Field>
        </div>
        {needsOverride && isOwner && (
          <Field label="Override note (owner only)" hint="Why is this certificate issued despite the rules? Saved in the audit log.">
            <textarea className={`${inputCls} min-h-[70px]`} value={overrideNote} maxLength={300} onChange={(e) => setOverrideNote(e.target.value)} required minLength={5} />
          </Field>
        )}
        {needsOverride && !isOwner && (
          <div className="text-[11px] font-bold text-rose-700">Only the owner can approve a request that fails these rules.</div>
        )}
        <Notice msg={msg} />
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button type="submit" className={btnPrimary} disabled={saving || (needsOverride && !isOwner)}>
            <Check className="w-3.5 h-3.5" />{saving ? 'Approving…' : needsOverride ? 'Approve with override' : 'Approve & issue'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function RejectRequestModal({ row, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await certificateModel.rejectRequest(row.id, reason.trim());
      onDone(res.message);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal title={`Reject request · ${row.studentName}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-[11px] font-semibold text-slate-500">The student will see this reason and can apply again later.</p>
        <Field label="Reason">
          <textarea className={`${inputCls} min-h-[70px]`} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} required minLength={3} placeholder="e.g. Attendance not yet 75%" />
        </Field>
        <Notice msg={msg} />
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button type="submit" className="flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer" disabled={saving}>
            <XCircle className="w-3.5 h-3.5" />{saving ? 'Rejecting…' : 'Reject'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// STUDENT REQUESTS (apply → approve/reject)
// ---------------------------------------------------------------------------
function RequestsTab({ onApproved }) {
  const { can, user } = useAuth();
  const isOwner = Boolean(user?.access?.isOwner);
  const canAdd = can('certificates', 'add');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [approving, setApproving] = useState(null);
  const [rejecting, setRejecting] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await certificateModel.requests('pending');
      setRows(res.data || []);
    } catch (e) {
      setRows([]);
      setMsg({ type: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end">
        <button className={btnGhost} onClick={load} disabled={loading}><RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />Refresh</button>
      </div>
      <Notice msg={msg} />
      <div className={`${card} overflow-hidden`}>
        {loading ? <Loading /> : !rows.length ? (
          <Empty icon={Inbox} text="No pending certificate requests." />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map((r) => (
              <div key={r.id} className="px-4 py-3 grid grid-cols-1 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.4fr)_auto] gap-3 items-center">
                <div className="min-w-0">
                  <div className="text-xs font-black text-slate-800 dark:text-white truncate">{r.studentName} <span className="text-slate-400 font-bold">{r.studentId}</span></div>
                  <div className="text-[10px] font-bold text-slate-500 truncate">{r.courseName} · {r.admissionNo} · {r.branchCode}</div>
                  <div className="text-[10px] font-semibold text-slate-400 flex items-center gap-1 mt-0.5"><Clock className="w-3 h-3" />Applied {fmtDate(r.requestedAt)}</div>
                </div>
                <div className="flex flex-wrap gap-1.5 items-center">
                  <Badge ok={r.attendancePct >= MIN_PCT}>Attendance {r.attendancePct}%</Badge>
                  <Badge ok={!r.feeDue}>{r.feeDue ? `Due ${rupees(r.feeDue)}` : 'Fee cleared'}</Badge>
                  {r.eligible ? <Badge ok><BadgeCheck className="w-3 h-3" />Eligible</Badge> : <Badge><ShieldAlert className="w-3 h-3" />Not eligible</Badge>}
                </div>
                <div className="flex justify-end gap-1.5">
                  {canAdd && (r.eligible || isOwner) && (
                    <button className={btnPrimary} onClick={() => setApproving(r)}><Check className="w-3.5 h-3.5" />Approve</button>
                  )}
                  {can('certificates', 'edit') && (
                    <button className={`${btnSmall} border-rose-200 text-rose-700 hover:bg-rose-50`} onClick={() => setRejecting(r)}><XCircle className="w-3.5 h-3.5" />Reject</button>
                  )}
                </div>
                {!r.eligible && r.reasons?.length > 0 && (
                  <div className="lg:col-span-3 text-[10px] font-semibold text-slate-500">{r.reasons.join(' · ')}</div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {approving && (
        <ApproveRequestModal
          row={approving}
          isOwner={isOwner}
          onClose={() => setApproving(null)}
          onApproved={(cert, message) => {
            setApproving(null);
            setMsg({ type: 'ok', text: message });
            load();
            onApproved?.(cert);
          }}
        />
      )}
      {rejecting && (
        <RejectRequestModal
          row={rejecting}
          onClose={() => setRejecting(null)}
          onDone={(message) => { setRejecting(null); setMsg({ type: 'ok', text: message }); load(); }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// MAIN
// ---------------------------------------------------------------------------
export function CertificatesView() {
  const [tab, setTab] = useState('requests');
  const [refreshKey, setRefreshKey] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    let alive = true;
    certificateModel.requests('pending').then((r) => { if (alive) setPendingCount((r.data || []).length); }).catch(() => {});
    return () => { alive = false; };
  }, [refreshKey]);

  const TABS = [
    { key: 'requests', label: 'Student requests', icon: Inbox, count: pendingCount },
    { key: 'ready', label: 'Ready to issue', icon: FileCheck2 },
    { key: 'issued', label: 'Issued', icon: Award }
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white">Certificates</h1>
          <p className="text-xs font-semibold text-slate-500">
            A student applies from their portal once their admission is approved; approve here to issue. Eligible = {MIN_PCT}% attendance + full fee paid (or free course). Anyone can check a certificate at codegurru.in/verify.
          </p>
        </div>
        <div className="flex gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {TABS.map(({ key, label, icon: Icon, count }) => (
            <button key={key} onClick={() => setTab(key)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-black cursor-pointer ${tab === key ? 'bg-indigo-700 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
              <Icon className="w-3.5 h-3.5" />{label}
              {Boolean(count) && <span className={`px-1.5 py-0.5 rounded-full text-[9px] ${tab === key ? 'bg-white/20' : 'bg-rose-100 text-rose-700'}`}>{count}</span>}
            </button>
          ))}
        </div>
      </div>
      {tab === 'requests' && <RequestsTab onApproved={(cert) => { setRefreshKey((k) => k + 1); if (cert && window.confirm(`Certificate ${cert.certNo} issued. Print it now?`)) printCertificate(cert); }} />}
      {tab === 'ready' && <ReadyTab onIssued={(cert) => { setRefreshKey((k) => k + 1); if (cert && window.confirm(`Certificate ${cert.certNo} issued. Print it now?`)) printCertificate(cert); }} />}
      {tab === 'issued' && <IssuedTab refreshKey={refreshKey} />}
    </div>
  );
}

export default CertificatesView;
