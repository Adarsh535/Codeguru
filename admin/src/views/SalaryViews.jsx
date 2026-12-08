/**
 * ============================================================================
 * VIEW: STAFF SALARY (SalaryViews.jsx)
 * ============================================================================
 * SalaryView     → Master Admin / "Staff Salary" role: month sheet, salary setup, advances, rules
 *                  everyone else: My Salary
 * MySalaryCard   → small card on the dashboard for staff
 * Flow: setup → Generate month (from attendance) → bonus / advance → Approve → Pay (receipt)
 * The server checks every rule; buttons are only hidden here.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Wallet, RefreshCw, X, Save, Plus, Trash2, Download, CheckCircle2, RotateCcw, IndianRupee, Calculator,
  Users, Settings2, HandCoins, MessageCircleQuestion, AlertTriangle, CalendarDays
} from 'lucide-react';
import { payrollModel, rupees, PAY_MODE_LABELS, SLIP_STATUS } from '../models/payrollModel';
import { downloadSalarySlip, downloadSalaryReceipt, downloadAdvanceReceipt } from '../utils/salaryDocs';
import { useAuth } from '../context/AuthContext';
import { realtimeAdminService } from '../services/realtimeAdminService';

const inputCls = 'mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:border-blue-500';
const btnPrimary = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer';
const btnGreen = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer';
const btnGhost = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer disabled:opacity-50';
const btnDanger = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-bold cursor-pointer disabled:opacity-50';
const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs';

const istNow = () => new Date(Date.now() + 5.5 * 3600 * 1000);
const thisMonth = () => istNow().toISOString().slice(0, 7);
const lastMonth = () => { const d = istNow(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };
const todayKey = () => istNow().toISOString().slice(0, 10);
const fmtDay = (k) => (k ? new Date(`${k}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const fmtTime = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

function Field({ label, hint, children }) {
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
  return <div className={`px-3 py-2 rounded-xl text-xs font-bold ${ok ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-rose-50 text-rose-700 border border-rose-100'}`}>{msg.text}</div>;
}

function Modal({ title, onClose, children, wide }) {
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-start justify-center bg-slate-900/40 p-4 overflow-y-auto" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`${card} w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} my-8`}>
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-black text-slate-900 dark:text-white">{title}</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>,
    document.body
  );
}

function Status({ status }) {
  const s = SLIP_STATUS[status] || SLIP_STATUS.draft;
  return <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black whitespace-nowrap ${s.cls}`}>{s.label}</span>;
}

function Stat({ label, value, sub, tone = 'text-slate-900' }) {
  return (
    <div className={`${card} p-4`}>
      <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">{label}</div>
      <div className={`text-lg font-black mt-1 ${tone} dark:text-white`}>{value}</div>
      {sub && <div className="text-[10px] font-semibold text-slate-400 mt-0.5">{sub}</div>}
    </div>
  );
}

/** Download a slip or a receipt (loads the full slip with branch details first) */
const openSlipPdf = async (id, setMsg) => {
  try { downloadSalarySlip(await payrollModel.slip(id)); } catch (e) { setMsg?.({ type: 'error', text: e.message }); }
};
const openReceiptPdf = async (slipId, paymentId, setMsg) => {
  try {
    const s = await payrollModel.slip(slipId);
    const p = s.payments.find((x) => String(x.id) === String(paymentId));
    if (p) downloadSalaryReceipt(s, p);
  } catch (e) { setMsg?.({ type: 'error', text: e.message }); }
};
const openAdvancePdf = async (id, setMsg) => {
  try { downloadAdvanceReceipt(await payrollModel.advance(id)); } catch (e) { setMsg?.({ type: 'error', text: e.message }); }
};

/** Attendance + money breakup of one slip */
function Breakup({ s }) {
  const c = s.counts || {};
  const line = (label, value, cls = '') => (
    <div className="flex justify-between gap-2 py-1 border-b border-slate-50 dark:border-slate-800 text-xs"><span className="text-slate-500 font-semibold">{label}</span><span className={`font-bold ${cls}`}>{value}</span></div>
  );
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div>
        <h4 className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1">Attendance</h4>
        {line('Working days', `${s.workingDays} (+${s.offDays} Sunday / holiday)`)}
        {line('Present', (c.present || 0) + (c.late || 0))}
        {line('Late marks', c.late || 0)}
        {line('Half days', c.half_day || 0)}
        {line('Leaves', `${c.leave || 0} (paid ${s.paidLeaveUsed} of ${s.paidLeaves})`)}
        {line('Absent', c.absent || 0, c.absent ? 'text-rose-600' : '')}
        {c.notJoined ? line('Before joining', c.notJoined) : null}
        {c.untracked ? line('Before attendance started (paid)', c.untracked) : null}
        {c.upcoming ? line('Days not reached yet (paid)', c.upcoming) : null}
        {s.latePenaltyDays ? line('Late rule cut', `${s.latePenaltyDays} day`) : null}
        {line('Loss-of-pay days', s.lopDays, s.lopDays ? 'text-rose-600' : '')}
      </div>
      <div>
        <h4 className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1">Salary</h4>
        {line('Basic salary', rupees(s.monthlySalary))}
        {s.allowance ? line('Allowance', rupees(s.allowance)) : null}
        {s.bonus ? line(`Bonus${s.bonusNote ? ` (${s.bonusNote})` : ''}`, `+ ${rupees(s.bonus)}`, 'text-emerald-600') : null}
        {s.attendanceDeduction ? line(`Leave / absence cut (${s.lopDays} × ${rupees(s.perDay)})`, `− ${rupees(s.attendanceDeduction)}`, 'text-rose-600') : null}
        {s.fixedDeduction ? line(s.fixedDeductionLabel || 'Fixed deduction', `− ${rupees(s.fixedDeduction)}`, 'text-rose-600') : null}
        {s.advanceRecovery ? line('Advance recovered', `− ${rupees(s.advanceRecovery)}`, 'text-rose-600') : null}
        {s.otherDeduction ? line(`Other${s.otherNote ? ` (${s.otherNote})` : ''}`, `− ${rupees(s.otherDeduction)}`, 'text-rose-600') : null}
        <div className="flex justify-between gap-2 pt-2 text-sm"><span className="font-black">Net salary</span><span className="font-black text-blue-700">{rupees(s.net)}</span></div>
        {s.paidAmount > 0 && <div className="flex justify-between gap-2 text-xs"><span className="font-semibold text-slate-500">Paid</span><span className="font-bold text-emerald-600">{rupees(s.paidAmount)}</span></div>}
        {s.status !== 'draft' && s.balance > 0 && <div className="flex justify-between gap-2 text-xs"><span className="font-semibold text-slate-500">Balance</span><span className="font-bold text-amber-600">{rupees(s.balance)}</span></div>}
      </div>
    </div>
  );
}

// ===========================================================================
// ADMIN: ONE SLIP (adjust, approve, pay, receipts, question)
// ===========================================================================

function SlipModal({ id, onClose, onChanged }) {
  const { can } = useAuth();
  const canEdit = can('payroll', 'edit');
  const canDelete = can('payroll', 'delete');
  const [s, setS] = useState(null);
  const [adj, setAdj] = useState(null);
  const [pay, setPay] = useState({ amount: '', date: todayKey(), mode: 'bank', reference: '', note: '' });
  const [reply, setReply] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await payrollModel.slip(id);
      setS(d);
      setAdj({ bonus: d.bonus || '', bonusNote: d.bonusNote, advanceRecovery: d.advanceRecovery || '', otherDeduction: d.otherDeduction || '', otherNote: d.otherNote });
      setPay((p) => ({ ...p, amount: d.balance || '' }));
    } catch (e) { setMsg({ type: 'error', text: e.message }); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const run = async (fn, after) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
      setMsg({ type: 'ok', text: r?.message || 'Done' });
      onChanged();
      if (after) after(r); else load();
    } catch (e) { setMsg({ type: 'error', text: e.message }); } finally { setBusy(false); }
  };

  if (!s) return <Modal title="Salary" onClose={onClose}><Notice msg={msg} />{!msg && <p className="text-xs font-semibold text-slate-400">Loading…</p>}</Modal>;
  const draft = s.status === 'draft';
  const locked = s.isSelfBlocked;

  return (
    <Modal title={`${s.name} · ${s.monthLabel}`} onClose={onClose} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-500">
          <Status status={s.status} />
          {s.slipNo && <span>Slip {s.slipNo}</span>}
          <span>· {s.roleName}</span>
          {!s.monthComplete && <span className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-700">Month not over — recalculate at month end</span>}
          {s.approvedByName && <span>· Approved by {s.approvedByName}</span>}
        </div>

        <Breakup s={s} />

        {draft && canEdit && !locked && adj && (
          <div className={`${card} p-4 space-y-2`}>
            <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500">Add / cut before approving</h4>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Bonus / incentive (₹)"><input type="number" min={0} value={adj.bonus} onChange={(e) => setAdj({ ...adj, bonus: e.target.value })} className={inputCls} /></Field>
              <Field label="Bonus reason"><input value={adj.bonusNote} onChange={(e) => setAdj({ ...adj, bonusNote: e.target.value })} className={inputCls} placeholder="e.g. 5 admissions" /></Field>
              <Field label="Advance to recover (₹)" hint="Filled with the advance still due"><input type="number" min={0} value={adj.advanceRecovery} onChange={(e) => setAdj({ ...adj, advanceRecovery: e.target.value })} className={inputCls} /></Field>
              <div />
              <Field label="Other cut (₹)"><input type="number" min={0} value={adj.otherDeduction} onChange={(e) => setAdj({ ...adj, otherDeduction: e.target.value })} className={inputCls} /></Field>
              <Field label="Reason for other cut"><input value={adj.otherNote} onChange={(e) => setAdj({ ...adj, otherNote: e.target.value })} className={inputCls} placeholder="Required when cutting" /></Field>
            </div>
            <div className="flex justify-end"><button className={btnGhost} disabled={busy} onClick={() => run(() => payrollModel.updateSlip(id, adj))}><Save className="w-3.5 h-3.5" /> Save changes</button></div>
          </div>
        )}

        {s.status !== 'draft' && s.balance > 0 && canEdit && !locked && (
          <div className={`${card} p-4 space-y-2`}>
            <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500">Pay salary (balance {rupees(s.balance)})</h4>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              <Field label="Amount (₹)"><input type="number" min={1} max={s.balance} value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} className={inputCls} /></Field>
              <Field label="Date"><input type="date" max={todayKey()} value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} className={inputCls} /></Field>
              <Field label="Paid by">
                <select value={pay.mode} onChange={(e) => setPay({ ...pay, mode: e.target.value })} className={inputCls}>
                  {Object.entries(PAY_MODE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
              <Field label="UTR / cheque no."><input value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} className={inputCls} placeholder="Optional" /></Field>
            </div>
            <Field label="Note (optional)"><input value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} className={inputCls} /></Field>
            <div className="flex justify-end">
              <button className={btnGreen} disabled={busy || !(Number(pay.amount) > 0)}
                onClick={() => run(() => payrollModel.pay(id, pay), (r) => { load(); if (r?.paymentId && window.confirm(`${r.message}\n\nDownload the payment receipt now?`)) openReceiptPdf(id, r.paymentId, setMsg); })}>
                <IndianRupee className="w-3.5 h-3.5" /> {busy ? 'Saving…' : `Mark ${rupees(pay.amount || 0)} paid`}
              </button>
            </div>
          </div>
        )}

        {s.payments.length > 0 && (
          <div>
            <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-1">Payments</h4>
            <div className="space-y-1.5">
              {s.payments.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <span className="font-black">{rupees(p.amount)}</span>
                    <span className="ml-2 text-slate-500 font-semibold">{p.receiptNo} · {fmtDay(p.date)} · {PAY_MODE_LABELS[p.mode]}{p.reference ? ` · ${p.reference}` : ''} · by {p.paidByName}</span>
                  </div>
                  <div className="flex gap-1.5">
                    <button className={`${btnGhost} px-2.5 py-1.5`} onClick={() => openReceiptPdf(id, p.id, setMsg)}><Download className="w-3.5 h-3.5" /> Receipt</button>
                    {canDelete && !locked && <button className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer" title="Delete wrong payment"
                      onClick={() => window.confirm(`Delete payment ${p.receiptNo} of ${rupees(p.amount)}?`) && run(() => payrollModel.removePayment(id, p.id))}><Trash2 className="w-3.5 h-3.5" /></button>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {s.query && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-100 text-xs space-y-1.5">
            <div className="font-black text-amber-800 flex items-center gap-1.5"><MessageCircleQuestion className="w-3.5 h-3.5" /> Question from {s.name} · {fmtTime(s.query.at)}</div>
            <p className="text-amber-900 whitespace-pre-wrap">{s.query.text}</p>
            {s.query.reply && <p className="text-slate-700"><b>Reply ({s.query.repliedByName}):</b> {s.query.reply}</p>}
            {canEdit && s.query.open && (
              <div className="flex gap-2"><input value={reply} onChange={(e) => setReply(e.target.value)} className={`${inputCls} mt-0`} placeholder="Write a reply" />
                <button className={btnPrimary} disabled={busy || reply.trim().length < 2} onClick={() => run(() => payrollModel.reply(id, reply), () => { setReply(''); load(); })}>Reply</button></div>
            )}
          </div>
        )}

        <Notice msg={msg} />
        <div className="flex flex-wrap justify-between gap-2 pt-1">
          <div className="flex gap-2">
            {draft && canDelete && !locked && <button className={btnDanger} disabled={busy} onClick={() => window.confirm('Delete this draft?') && run(() => payrollModel.removeSlip(id), () => onClose())}><Trash2 className="w-3.5 h-3.5" /> Delete draft</button>}
            {!draft && canEdit && !locked && s.payments.length === 0 && <button className={btnGhost} disabled={busy} onClick={() => run(() => payrollModel.reopen(id))}><RotateCcw className="w-3.5 h-3.5" /> Reopen</button>}
          </div>
          <div className="flex gap-2">
            <button className={btnGhost} onClick={() => downloadSalarySlip(s)}><Download className="w-3.5 h-3.5" /> Salary slip PDF</button>
            {draft && canEdit && !locked && <button className={btnPrimary} disabled={busy} onClick={() => window.confirm(`Approve ${s.name}'s salary of ${rupees(s.net)}? Amounts lock and ${s.name} can see it.`) && run(() => payrollModel.approve(id))}><CheckCircle2 className="w-3.5 h-3.5" /> Approve</button>}
          </div>
        </div>
      </div>
    </Modal>
  );
}

// ===========================================================================
// ADMIN: MONTH SHEET
// ===========================================================================

function MonthSheet() {
  const { can } = useAuth();
  const [month, setMonth] = useState(lastMonth());
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try { setD(await payrollModel.month(month)); } catch (e) { setError(e.message); }
  }, [month]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => realtimeAdminService.subscribe('payroll_updated', () => load()), [load]);

  const generate = async () => {
    setBusy(true);
    setMsg(null);
    try { const r = await payrollModel.generate(month); setMsg({ type: 'ok', text: r.message }); load(); } catch (e) { setMsg({ type: 'error', text: e.message }); } finally { setBusy(false); }
  };

  const approveAll = async () => {
    const drafts = (d?.data || []).filter((s) => s.status === 'draft' && !s.isSelf);
    if (!drafts.length || !window.confirm(`Approve ${drafts.length} draft salar${drafts.length > 1 ? 'ies' : 'y'} of ${d.monthLabel}?`)) return;
    setBusy(true);
    setMsg(null);
    let okN = 0; const errs = [];
    for (const s of drafts) {
      try { await payrollModel.approve(s.id); okN += 1; } catch (e) { errs.push(`${s.name}: ${e.message}`); }
    }
    setMsg({ type: errs.length ? 'error' : 'ok', text: `${okN} approved${errs.length ? `. ${errs.join('; ')}` : ''}` });
    setBusy(false);
    load();
  };

  const t = d?.totals;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Month"><input type="month" value={month} max={thisMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} className={`${inputCls} w-44`} /></Field>
        <button className={btnGhost} onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
        {can('payroll', 'add') && <button className={btnPrimary} onClick={generate} disabled={busy || d?.isFuture}><Calculator className="w-3.5 h-3.5" /> {d?.data?.length ? 'Recalculate drafts' : 'Generate salary'}</button>}
        {can('payroll', 'edit') && (d?.data || []).some((s) => s.status === 'draft') && <button className={btnGhost} onClick={approveAll} disabled={busy}><CheckCircle2 className="w-3.5 h-3.5" /> Approve all drafts</button>}
      </div>
      {d && !d.monthComplete && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-100 text-[11px] font-bold text-amber-800">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {d.monthLabel} is not over yet. Days ahead are counted as paid — press "Recalculate drafts" after the month ends.
        </div>
      )}
      <Notice msg={msg} />
      {error && <Notice msg={{ type: 'error', text: error }} />}
      {t && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label="Total salary" value={rupees(t.net)} sub={`${d.data.length} staff · ${d.monthLabel}`} />
          <Stat label="Paid" value={rupees(t.paid)} tone="text-emerald-600" sub={`${t.count.paid} fully paid`} />
          <Stat label="To pay" value={rupees(t.pending)} tone="text-amber-600" sub={`${t.count.approved + t.count.partial} waiting · ${t.count.draft} draft`} />
          <Stat label="Questions" value={d.openQueries} tone={d.openQueries ? 'text-rose-600' : 'text-slate-900'} sub="from staff about their slip" />
        </div>
      )}
      {d?.notGenerated?.length > 0 && d.data.length > 0 && (
        <p className="text-[11px] font-semibold text-slate-500">Not in this month yet: {d.notGenerated.map((s) => s.name).join(', ')} — press "Recalculate drafts".</p>
      )}
      {d?.noSalary?.length > 0 && (
        <p className="text-[11px] font-semibold text-slate-500">Salary not set: {d.noSalary.map((s) => s.name).join(', ')} (see "Salary setup").</p>
      )}
      <div className={`${card} overflow-x-auto`}>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[10px] font-black uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800">
              <th className="px-4 py-3">Staff</th><th className="px-4 py-3 text-right">Salary</th><th className="px-4 py-3 text-right">Leave cut</th><th className="px-4 py-3 text-right">+ / −</th><th className="px-4 py-3 text-right">Net</th><th className="px-4 py-3 text-right">Paid</th><th className="px-4 py-3">Status</th><th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {!d ? (
              <tr><td colSpan={8} className="px-4 py-6 text-center text-slate-400 font-semibold">Loading…</td></tr>
            ) : d.data.length === 0 ? (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400 font-semibold">No salary made for {d.monthLabel} yet.{can('payroll', 'add') ? ' Press "Generate salary".' : ''}</td></tr>
            ) : d.data.map((s) => {
              const plusMinus = (s.bonus || 0) - (s.fixedDeduction || 0) - (s.advanceRecovery || 0) - (s.otherDeduction || 0);
              return (
                <tr key={s.id} className="border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-2.5"><div className="font-bold text-slate-900 dark:text-white">{s.name}{s.query?.open ? <span className="ml-1.5 text-rose-600" title="Question waiting">●</span> : null}</div><div className="text-[10px] text-slate-400">{s.roleName}</div></td>
                  <td className="px-4 py-2.5 text-right font-semibold">{rupees(s.gross)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-rose-600">{s.attendanceDeduction ? `− ${rupees(s.attendanceDeduction)}` : '—'}<div className="text-[10px] text-slate-400">{s.lopDays ? `${s.lopDays} day` : ''}</div></td>
                  <td className={`px-4 py-2.5 text-right font-semibold ${plusMinus < 0 ? 'text-rose-600' : plusMinus > 0 ? 'text-emerald-600' : ''}`}>{plusMinus ? `${plusMinus > 0 ? '+' : '−'} ${rupees(Math.abs(plusMinus))}` : '—'}</td>
                  <td className="px-4 py-2.5 text-right font-black">{rupees(s.net)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-emerald-600">{s.paidAmount ? rupees(s.paidAmount) : '—'}</td>
                  <td className="px-4 py-2.5"><Status status={s.status} /></td>
                  <td className="px-4 py-2.5 text-right"><button className={`${btnGhost} px-3 py-1.5`} onClick={() => setOpenId(s.id)}>{s.status === 'draft' ? 'Check' : s.balance > 0 ? 'Pay' : 'Open'}</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {openId && <SlipModal id={openId} onClose={() => setOpenId(null)} onChanged={load} />}
    </div>
  );
}

// ===========================================================================
// ADMIN: SALARY SETUP
// ===========================================================================

function ProfileForm({ staff, onClose, onSaved }) {
  const p = staff.profile || {};
  const [f, setF] = useState({
    monthlySalary: p.monthlySalary || '', allowance: p.allowance || '', fixedDeduction: p.fixedDeduction || '',
    fixedDeductionLabel: p.fixedDeductionLabel || 'PF / TDS', paidLeavesPerMonth: p.paidLeavesPerMonth ?? 1,
    effectiveFrom: p.effectiveFrom || thisMonth(), joinedOn: p.joinedOn || '', payMode: p.payMode || 'bank', payNote: p.payNote || ''
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try { const r = await payrollModel.saveProfile(staff.id, f); onSaved(r.message); } catch (err) { setMsg({ type: 'error', text: err.message }); } finally { setBusy(false); }
  };
  return (
    <Modal title={`Salary — ${staff.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Monthly salary (₹)"><input type="number" min={1} value={f.monthlySalary} onChange={set('monthlySalary')} className={inputCls} required /></Field>
          <Field label="Allowance (₹ / month)" hint="Travel, phone…"><input type="number" min={0} value={f.allowance} onChange={set('allowance')} className={inputCls} /></Field>
          <Field label="Fixed deduction (₹ / month)"><input type="number" min={0} value={f.fixedDeduction} onChange={set('fixedDeduction')} className={inputCls} /></Field>
          <Field label="Deduction name"><input value={f.fixedDeductionLabel} onChange={set('fixedDeductionLabel')} className={inputCls} placeholder="PF / TDS" /></Field>
          <Field label="Paid leaves per month" hint="Leaves above this are cut"><input type="number" min={0} max={10} step={0.5} value={f.paidLeavesPerMonth} onChange={set('paidLeavesPerMonth')} className={inputCls} /></Field>
          <Field label="Salary from (month)"><input type="month" value={f.effectiveFrom} onChange={set('effectiveFrom')} className={inputCls} /></Field>
          <Field label="Joining date" hint={`Empty = account date (${fmtDay(staff.joinedDay)})`}><input type="date" max={todayKey()} value={f.joinedOn} onChange={set('joinedOn')} className={inputCls} /></Field>
          <Field label="Usually paid by">
            <select value={f.payMode} onChange={set('payMode')} className={inputCls}>{Object.entries(PAY_MODE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </Field>
        </div>
        <Field label="Payment note (optional)" hint="e.g. UPI ID. Do not write full bank account numbers here."><input value={f.payNote} onChange={set('payNote')} className={inputCls} /></Field>
        {(p.history || []).length > 0 && (
          <div className="text-[11px]">
            <div className="font-black uppercase tracking-wider text-slate-400 text-[10px] mb-1">Salary history</div>
            {p.history.map((h, i) => <div key={i} className="text-slate-600 font-semibold">{rupees(h.monthlySalary)}{h.allowance ? ` + ${rupees(h.allowance)}` : ''} from {h.effectiveFrom} · by {h.changedByName} · {fmtTime(h.at)}</div>)}
          </div>
        )}
        <Notice msg={msg} />
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button className={btnPrimary} disabled={busy}><Save className="w-3.5 h-3.5" /> {busy ? 'Saving…' : 'Save salary'}</button>
        </div>
      </form>
    </Modal>
  );
}

function SalarySetup() {
  const { can } = useAuth();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState(null);
  const [editing, setEditing] = useState(null);
  const load = useCallback(async () => {
    setError('');
    try { setD(await payrollModel.staff()); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => realtimeAdminService.subscribe('payroll_updated', () => load()), [load]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-slate-500">Monthly salary of every staff member{d ? ` · total ${rupees(d.monthlyTotal)} / month` : ''}.</p>
        <button className={btnGhost} onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
      </div>
      <Notice msg={msg} />
      {error && <Notice msg={{ type: 'error', text: error }} />}
      <div className={`${card} overflow-x-auto`}>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[10px] font-black uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800">
              <th className="px-4 py-3">Staff</th><th className="px-4 py-3 text-right">Salary</th><th className="px-4 py-3 text-right">Allowance</th><th className="px-4 py-3 text-right">Fixed cut</th><th className="px-4 py-3 text-right">Paid leaves</th><th className="px-4 py-3 text-right">Advance due</th><th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {!d ? <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-400 font-semibold">Loading…</td></tr>
              : d.data.length === 0 ? <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-400 font-semibold">No staff yet.</td></tr>
              : d.data.map((s) => (
                <tr key={s.id} className="border-b border-slate-50 dark:border-slate-800">
                  <td className="px-4 py-2.5"><div className="font-bold text-slate-900 dark:text-white">{s.name}</div><div className="text-[10px] text-slate-400">{s.roleName}{s.branchCode ? ` · ${s.branchCode}` : ''}</div></td>
                  <td className="px-4 py-2.5 text-right font-black">{s.profile ? rupees(s.profile.monthlySalary) : <span className="text-amber-600">Not set</span>}</td>
                  <td className="px-4 py-2.5 text-right font-semibold">{s.profile?.allowance ? rupees(s.profile.allowance) : '—'}</td>
                  <td className="px-4 py-2.5 text-right font-semibold">{s.profile?.fixedDeduction ? `${rupees(s.profile.fixedDeduction)} ${s.profile.fixedDeductionLabel}` : '—'}</td>
                  <td className="px-4 py-2.5 text-right font-semibold">{s.profile ? s.profile.paidLeavesPerMonth : '—'}</td>
                  <td className={`px-4 py-2.5 text-right font-semibold ${s.advanceDue ? 'text-amber-600' : ''}`}>{s.advanceDue ? rupees(s.advanceDue) : '—'}</td>
                  <td className="px-4 py-2.5 text-right">{can('payroll', 'edit') && !s.isSelf && <button className={`${btnGhost} px-3 py-1.5`} onClick={() => setEditing(s)}>{s.profile ? 'Edit' : 'Set salary'}</button>}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {editing && <ProfileForm staff={editing} onClose={() => setEditing(null)} onSaved={(m) => { setEditing(null); setMsg({ type: 'ok', text: m }); load(); }} />}
    </div>
  );
}

// ===========================================================================
// ADMIN: ADVANCES
// ===========================================================================

function Advances() {
  const { can } = useAuth();
  const [rows, setRows] = useState([]);
  const [staff, setStaff] = useState([]);
  const [f, setF] = useState({ adminId: '', amount: '', date: todayKey(), mode: 'cash', reference: '', note: '' });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const [a, s] = await Promise.all([payrollModel.advances(), payrollModel.staff()]);
      setRows(a.data || []);
      setStaff((s.data || []).filter((x) => !x.isSelf));
    } catch (e) { setMsg({ type: 'error', text: e.message }); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => realtimeAdminService.subscribe('payroll_updated', () => load()), [load]);
  const dueOf = useMemo(() => new Map(staff.map((s) => [s.id, s.advanceDue])), [staff]);

  const give = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const r = await payrollModel.giveAdvance(f);
      setMsg({ type: 'ok', text: r.message });
      setF({ ...f, amount: '', reference: '', note: '' });
      load();
      if (window.confirm('Download the advance receipt now?')) openAdvancePdf(r.data.id, setMsg);
    } catch (err) { setMsg({ type: 'error', text: err.message }); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      {can('payroll', 'add') && (
        <form onSubmit={give} className={`${card} p-4 space-y-2`}>
          <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500">Give advance (cut from the next salary)</h4>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <Field label="Staff">
              <select value={f.adminId} onChange={(e) => setF({ ...f, adminId: e.target.value })} className={inputCls} required>
                <option value="">Pick…</option>
                {staff.map((s) => <option key={s.id} value={s.id}>{s.name}{s.advanceDue ? ` (due ${rupees(s.advanceDue)})` : ''}</option>)}
              </select>
            </Field>
            <Field label="Amount (₹)"><input type="number" min={1} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} className={inputCls} required /></Field>
            <Field label="Date"><input type="date" max={todayKey()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className={inputCls} /></Field>
            <Field label="Paid by">
              <select value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })} className={inputCls}>{Object.entries(PAY_MODE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="UTR / cheque no."><input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} className={inputCls} placeholder="Optional" /></Field>
            <Field label="Reason"><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} className={inputCls} placeholder="Optional" /></Field>
          </div>
          <div className="flex justify-end"><button className={btnPrimary} disabled={busy || !f.adminId || !(Number(f.amount) > 0)}><HandCoins className="w-3.5 h-3.5" /> {busy ? 'Saving…' : 'Give advance'}</button></div>
        </form>
      )}
      <Notice msg={msg} />
      <div className={`${card} overflow-x-auto`}>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[10px] font-black uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800">
              <th className="px-4 py-3">Date</th><th className="px-4 py-3">Staff</th><th className="px-4 py-3">Receipt</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3">Mode</th><th className="px-4 py-3 text-right">Still due</th><th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? <tr><td colSpan={7} className="px-4 py-6 text-center text-slate-400 font-semibold">No advance given yet.</td></tr> : rows.map((a) => (
              <tr key={a.id} className="border-b border-slate-50 dark:border-slate-800">
                <td className="px-4 py-2.5 font-semibold text-slate-500 whitespace-nowrap">{fmtDay(a.date)}</td>
                <td className="px-4 py-2.5 font-bold">{a.name}{a.note ? <div className="text-[10px] font-semibold text-slate-400">{a.note}</div> : null}</td>
                <td className="px-4 py-2.5 font-semibold">{a.receiptNo}</td>
                <td className="px-4 py-2.5 text-right font-black">{rupees(a.amount)}</td>
                <td className="px-4 py-2.5 font-semibold">{PAY_MODE_LABELS[a.mode]}</td>
                <td className="px-4 py-2.5 text-right font-semibold text-amber-600">{dueOf.has(String(a.adminId)) ? rupees(dueOf.get(String(a.adminId))) : '—'}</td>
                <td className="px-4 py-2.5">
                  <div className="flex justify-end gap-1.5">
                    <button className={`${btnGhost} px-2.5 py-1.5`} onClick={() => openAdvancePdf(a.id, setMsg)}><Download className="w-3.5 h-3.5" /> Receipt</button>
                    {can('payroll', 'delete') && <button className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer" title="Delete"
                      onClick={async () => { if (!window.confirm(`Delete advance ${a.receiptNo}?`)) return; try { await payrollModel.removeAdvance(a.id); load(); } catch (e) { setMsg({ type: 'error', text: e.message }); } }}><Trash2 className="w-3.5 h-3.5" /></button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[10px] font-semibold text-slate-400">"Still due" is the total for that staff member (all advances minus what approved salaries have recovered).</p>
    </div>
  );
}

// ===========================================================================
// ADMIN: RULES
// ===========================================================================

function Rules() {
  const { can } = useAuth();
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => { payrollModel.config().then(setF).catch((e) => setMsg({ type: 'error', text: e.message })); }, []);
  if (!f) return <Notice msg={msg} />;
  const save = async () => {
    setMsg(null);
    try { const r = await payrollModel.saveConfig(f); setF(r.data); setMsg({ type: 'ok', text: r.message }); } catch (e) { setMsg({ type: 'error', text: e.message }); }
  };
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className={`${card} p-4 space-y-3`}>
        <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500">Salary rules</h4>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Every … late marks"><input type="number" min={0} max={31} value={f.lateCount} onChange={(e) => setF({ ...f, lateCount: e.target.value })} className={inputCls} disabled={!can('payroll', 'edit')} /></Field>
          <Field label="… cut">
            <select value={f.lateDeductDays} onChange={(e) => setF({ ...f, lateDeductDays: Number(e.target.value) })} className={inputCls} disabled={!can('payroll', 'edit')}>
              <option value={0}>Nothing</option><option value={0.5}>½ day</option><option value={1}>1 day</option>
            </select>
          </Field>
          <Field label="Salary paid by date"><input type="number" min={1} max={28} value={f.payDay} onChange={(e) => setF({ ...f, payDay: e.target.value })} className={inputCls} disabled={!can('payroll', 'edit')} /></Field>
        </div>
        <p className="text-[11px] font-semibold text-slate-500">Paid leaves per month are set per staff member in "Salary setup". Office timings, Sundays and holidays come from Staff Attendance.</p>
        <Notice msg={msg} />
        {can('payroll', 'edit') && <div className="flex justify-end"><button className={btnPrimary} onClick={save}><Save className="w-3.5 h-3.5" /> Save rules</button></div>}
      </div>
      <div className={`${card} p-4 text-xs text-slate-600 dark:text-slate-300 space-y-1.5`}>
        <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500">How salary is calculated</h4>
        <p><b>1 day salary</b> = (salary + allowance) ÷ working days of the month (Sundays and holidays are paid, not counted).</p>
        <p><b>Cut:</b> absent = 1 day, half day = ½ day, leaves above the paid limit, days before joining, and the late rule ({f.lateDeductDays ? `every ${f.lateCount} late = ${f.lateDeductDays === 1 ? '1 day' : '½ day'}` : 'off'}).</p>
        <p><b>Net</b> = salary + allowance − leave cut − fixed deduction + bonus − advance − other cut.</p>
        <p>Draft → you check and add bonus → <b>Approve</b> (staff can see it) → <b>Pay</b> (full or part, each payment gets a receipt).</p>
      </div>
    </div>
  );
}

// ===========================================================================
// STAFF: MY SALARY
// ===========================================================================

function MySalary() {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState(null);
  const [asking, setAsking] = useState(null);
  const [question, setQuestion] = useState('');
  const load = useCallback(async () => {
    setError('');
    try { setD(await payrollModel.me()); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => realtimeAdminService.subscribe('payroll_updated', () => load()), [load]);

  const ask = async () => {
    setMsg(null);
    try { const r = await payrollModel.ask(asking.id, question); setMsg({ type: 'ok', text: r.message }); setAsking(null); setQuestion(''); load(); } catch (e) { setMsg({ type: 'error', text: e.message }); }
  };

  if (error) return <Notice msg={{ type: 'error', text: error }} />;
  if (!d) return <p className="text-xs font-semibold text-slate-400">Loading…</p>;
  const latest = d.latest;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="My monthly salary" value={d.profile ? rupees(d.profile.monthlySalary + (d.profile.allowance || 0)) : 'Not set yet'} sub={d.profile ? `${d.profile.paidLeavesPerMonth} paid leave / month${d.profile.fixedDeduction ? ` · ${d.profile.fixedDeductionLabel} ${rupees(d.profile.fixedDeduction)}` : ''}` : 'The admin will set it'} />
        <Stat label={latest ? `${latest.monthLabel} salary` : 'Last salary'} value={latest ? rupees(latest.net) : '—'} sub={latest ? SLIP_STATUS[latest.status]?.label : d.waitingFor ? `${d.waitingFor.monthLabel}: not made yet` : ''} tone="text-blue-700" />
        <Stat label="Paid" value={latest ? rupees(latest.paidAmount) : '—'} tone="text-emerald-600" sub={latest && latest.balance > 0 ? `${rupees(latest.balance)} still to come` : latest ? 'Fully paid' : ''} />
        <Stat label="Advance to return" value={rupees(d.advance?.due || 0)} tone={d.advance?.due ? 'text-amber-600' : 'text-slate-900'} sub="cut from coming salary" />
      </div>
      {d.waitingFor && <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5"><CalendarDays className="w-3.5 h-3.5" /> {d.waitingFor.monthLabel} salary is being prepared. It shows here once approved (usually by the {d.rules?.payDay}th).</p>}
      <Notice msg={msg} />
      <div className={`${card} overflow-x-auto`}>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[10px] font-black uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800">
              <th className="px-4 py-3">Month</th><th className="px-4 py-3 text-right">Net salary</th><th className="px-4 py-3 text-right">Paid</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Receipts</th><th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {d.slips.length === 0 ? <tr><td colSpan={6} className="px-4 py-6 text-center text-slate-400 font-semibold">No salary slip yet.</td></tr> : d.slips.map((s) => (
              <React.Fragment key={s.id}>
                <tr className="border-b border-slate-50 dark:border-slate-800">
                  <td className="px-4 py-2.5"><div className="font-bold text-slate-900 dark:text-white">{s.monthLabel}</div><div className="text-[10px] text-slate-400">{s.slipNo} · {s.lopDays ? `${s.lopDays} day cut` : 'no cut'}</div></td>
                  <td className="px-4 py-2.5 text-right font-black">{rupees(s.net)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-emerald-600">{s.paidAmount ? rupees(s.paidAmount) : '—'}</td>
                  <td className="px-4 py-2.5"><Status status={s.status} /></td>
                  <td className="px-4 py-2.5">
                    <div className="flex flex-wrap gap-1">
                      {s.payments.length === 0 ? <span className="text-slate-400">—</span> : s.payments.map((p) => (
                        <button key={p.id} className="px-2 py-1 rounded-lg border border-slate-200 text-[10px] font-bold hover:bg-slate-50 cursor-pointer flex items-center gap-1" onClick={() => openReceiptPdf(s.id, p.id, setMsg)} title={`${PAY_MODE_LABELS[p.mode]} · ${fmtDay(p.date)}`}>
                          <Download className="w-3 h-3" /> {rupees(p.amount)}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex justify-end gap-1.5">
                      <button className={`${btnGhost} px-2.5 py-1.5`} onClick={() => openSlipPdf(s.id, setMsg)}><Download className="w-3.5 h-3.5" /> Slip</button>
                      <button className={`${btnGhost} px-2.5 py-1.5`} onClick={() => setAsking(s)} title="Ask about this salary"><MessageCircleQuestion className="w-3.5 h-3.5" /></button>
                    </div>
                  </td>
                </tr>
                {s.query && (
                  <tr className="border-b border-slate-50 dark:border-slate-800"><td colSpan={6} className="px-4 pb-2.5 text-[11px]">
                    <span className="font-bold text-amber-700">Your question:</span> {s.query.text}
                    {s.query.reply ? <span className="ml-2"><b className="text-emerald-700">Reply ({s.query.repliedByName}):</b> {s.query.reply}</span> : <span className="ml-2 text-slate-400">(waiting for reply)</span>}
                  </td></tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {d.advances.length > 0 && (
        <div className={`${card} p-4`}>
          <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-2">My advances</h4>
          <div className="space-y-1.5">
            {d.advances.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span><b>{rupees(a.amount)}</b> <span className="text-slate-500 font-semibold">· {fmtDay(a.date)} · {a.receiptNo}{a.note ? ` · ${a.note}` : ''}</span></span>
                <button className={`${btnGhost} px-2.5 py-1.5`} onClick={() => openAdvancePdf(a.id, setMsg)}><Download className="w-3.5 h-3.5" /> Receipt</button>
              </div>
            ))}
          </div>
        </div>
      )}
      {asking && (
        <Modal title={`Question about ${asking.monthLabel} salary`} onClose={() => setAsking(null)}>
          <div className="space-y-3">
            {asking.query?.text && <p className="text-[11px] font-semibold text-amber-700">This replaces your earlier question.</p>}
            <Breakup s={asking} />
            <textarea rows={3} value={question} onChange={(e) => setQuestion(e.target.value)} className={inputCls} placeholder="e.g. I was on leave with permission on 12th, why is it cut?" />
            <div className="flex justify-end gap-2">
              <button className={btnGhost} onClick={() => setAsking(null)}>Cancel</button>
              <button className={btnPrimary} disabled={question.trim().length < 5} onClick={ask}>Send to admin</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ===========================================================================
// PAGE
// ===========================================================================

export function SalaryView() {
  const { can, user } = useAuth();
  const isOwner = Boolean(user?.access?.isOwner);
  const manager = can('payroll', 'view');
  const tabs = [
    ...(manager ? [['month', 'Month sheet', Wallet], ['setup', 'Salary setup', Users], ['advances', 'Advances', HandCoins], ['rules', 'Rules', Settings2]] : []),
    ...(!isOwner ? [['mine', 'My Salary', IndianRupee]] : [])
  ];
  const [tab, setTab] = useState(tabs[0]?.[0] || 'mine');
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2"><Wallet className="w-5 h-5 text-blue-600" /> {manager ? 'Staff Salary' : 'My Salary'}</h1>
        <p className="text-xs font-semibold text-slate-500">{manager ? 'Set salaries, make the month\'s salary from attendance, approve, pay and download slips & receipts.' : 'Your salary, payments, slips and receipts.'}</p>
      </div>
      {tabs.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {tabs.map(([k, label, Icon]) => (
            <button key={k} onClick={() => setTab(k)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${tab === k ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600 bg-white dark:bg-slate-900'}`}><Icon className="w-3.5 h-3.5" /> {label}</button>
          ))}
        </div>
      )}
      {tab === 'month' && <MonthSheet />}
      {tab === 'setup' && <SalarySetup />}
      {tab === 'advances' && <Advances />}
      {tab === 'rules' && <Rules />}
      {tab === 'mine' && <MySalary />}
    </div>
  );
}

/** Dashboard card for staff: latest salary and its status */
export function MySalaryCard({ onOpen }) {
  const [d, setD] = useState(null);
  const load = useCallback(() => { payrollModel.me().then(setD).catch(() => setD(null)); }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => realtimeAdminService.subscribe('payroll_updated', () => load()), [load]);
  if (!d || d.isOwner) return null;
  const s = d.latest;
  return (
    <button onClick={onOpen} className={`${card} w-full p-4 mb-4 text-left flex flex-wrap items-center justify-between gap-3 hover:border-blue-300 cursor-pointer`}>
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center"><Wallet className="w-5 h-5" /></div>
        <div>
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">My Salary{s ? ` · ${s.monthLabel}` : ''}</div>
          <div className="text-base font-black text-slate-900 dark:text-white">{s ? rupees(s.net) : d.profile ? `${rupees(d.profile.monthlySalary + (d.profile.allowance || 0))} / month` : 'Salary not set yet'}</div>
          {d.waitingFor && <div className="text-[10px] font-semibold text-slate-400">{d.waitingFor.monthLabel} salary is being prepared</div>}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {s && <Status status={s.status} />}
        {s && s.balance > 0 && s.status !== 'draft' && <span className="text-[11px] font-bold text-amber-600">{rupees(s.balance)} to come</span>}
        {d.advance?.due > 0 && <span className="text-[11px] font-bold text-slate-500">Advance due {rupees(d.advance.due)}</span>}
      </div>
    </button>
  );
}
