/**
 * ============================================================================
 * VIEWS: FEES & FINANCE (FinanceViews.jsx)
 * ============================================================================
 * Tabs:
 *   finance-payments → FeesPaymentsView (summary + fee dues + collect fee)
 *   finance-receipts → ReceiptsView     (all receipts, print, cancel)
 *   finance-invoices → InvoicesView     (GST tax invoices + monthly GST report)
 *   finance-expenses → ExpensesView     (branch expenses)
 * The backend enforces permissions and branch reach; these screens only hide
 * what the logged-in staff member cannot do.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Wallet, IndianRupee, AlertTriangle, CalendarClock, Search, RefreshCw, X, Printer, Ban,
  Plus, Trash2, Download, FileText, Receipt, CheckCircle2, ChevronLeft, ChevronRight
} from 'lucide-react';
import {
  financeModel, PAYMENT_MODES, EXPENSE_CATEGORIES, modeLabel, rupees, istToday, monthStart, monthEnd
} from '../models/financeModel';
import { accessModel } from '../models/accessModel';
import { systemModel } from '../models/systemModel';
import { useAuth } from '../context/AuthContext';
import { FeeRemindersButton } from './MessagingViews';
import { realtimeAdminService } from '../services/realtimeAdminService';

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const inputCls = 'mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:border-blue-500';
const filterCls = 'px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:border-blue-500';
const btnPrimary = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed';
const btnGhost = 'flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer disabled:opacity-50';
const btnDanger = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer';
const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs';
const th = 'px-4 py-3 text-[10px] font-black uppercase tracking-wider text-slate-400';
const td = 'px-4 py-3 text-xs font-semibold text-slate-700';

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

function Modal({ title, onClose, children, wide }) {
  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" onMouseDown={onClose}>
      <div className={`${card} w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} max-h-[90vh] overflow-y-auto p-5`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-black text-slate-900 dark:text-white">{title}</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

function Header({ title, subtitle, onRefresh, children }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs">
      <div>
        <h1 className="text-xl font-black text-slate-900 tracking-tight">{title}</h1>
        <p className="text-xs font-semibold text-slate-500">{subtitle}</p>
      </div>
      <div className="flex items-center gap-2">
        {children}
        {onRefresh && (
          <button onClick={onRefresh} className={btnGhost}><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
        )}
      </div>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, sub, tone = 'blue' }) {
  const tones = {
    blue: 'bg-blue-50 text-blue-600',
    green: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    rose: 'bg-rose-50 text-rose-600',
    violet: 'bg-violet-50 text-violet-600'
  };
  return (
    <div className={`${card} p-4 flex items-start gap-3`}>
      <div className={`p-2.5 rounded-xl ${tones[tone]}`}><Icon className="w-4 h-4" /></div>
      <div className="min-w-0">
        <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">{label}</div>
        <div className="text-lg font-black text-slate-900 truncate">{value}</div>
        {sub && <div className="text-[10px] font-semibold text-slate-400">{sub}</div>}
      </div>
    </div>
  );
}

function TableState({ cols, loading, empty, error }) {
  if (loading) return <tr><td colSpan={cols} className="px-5 py-10 text-center text-xs text-slate-400 font-semibold">Loading...</td></tr>;
  if (error) return <tr><td colSpan={cols} className="px-5 py-10 text-center text-xs text-rose-600 font-bold">{error}</td></tr>;
  return <tr><td colSpan={cols} className="px-5 py-10 text-center text-xs text-slate-400 font-semibold">{empty}</td></tr>;
}

function Pager({ page, total, limit, onPage }) {
  const pages = Math.max(1, Math.ceil((total || 0) / limit));
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100 text-xs font-semibold text-slate-500">
      <span>Page {page} of {pages} · {total} rows</span>
      <div className="flex gap-1.5">
        <button className={btnGhost} disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft className="w-3.5 h-3.5" /></button>
        <button className={btnGhost} disabled={page >= pages} onClick={() => onPage(page + 1)}><ChevronRight className="w-3.5 h-3.5" /></button>
      </div>
    </div>
  );
}

/** Owner / all-branch staff get a branch picker; others are fixed to their own branch */
function useBranches() {
  const { user } = useAuth();
  const access = user?.access || {};
  const multi = Boolean(access.isOwner || access.branchScope === 'all');
  const [branches, setBranches] = useState([]);
  useEffect(() => {
    if (!multi) return;
    accessModel.branches().then(setBranches).catch(() => setBranches([]));
  }, [multi]);
  return { multi, branches, ownBranch: access.branchCode || '' };
}

function BranchFilter({ multi, branches, value, onChange }) {
  if (!multi || branches.length < 2) return null;
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={filterCls} aria-label="Branch">
      <option value="">All branches</option>
      {branches.filter((b) => b.code).map((b) => <option key={b.code} value={b.code}>{b.title} ({b.code})</option>)}
    </select>
  );
}

/** Reload when any finance data changes (another counter collected a fee) */
const useLive = (load) => useEffect(() => realtimeAdminService.subscribe('finance_updated', () => load()), [load]);

const useDebounced = (value, ms = 350) => {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
};

// ---------------------------------------------------------------------------
// Printing (new window, plain A4 HTML, no external assets)
// ---------------------------------------------------------------------------

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money2 = (n) => rupees(n, { decimals: true });

const PRINT_CSS = `
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 12px; margin: 0; }
  .doc { max-width: 760px; margin: 0 auto; padding: 8px; position: relative; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1d4ed8; padding-bottom: 10px; }
  .brand { font-size: 20px; font-weight: 800; color: #1d4ed8; }
  .muted { color: #475569; }
  .small { font-size: 11px; }
  .title { text-align: right; }
  .title h1 { margin: 0; font-size: 18px; letter-spacing: 1px; }
  .grid { display: flex; gap: 16px; margin: 14px 0; }
  .box { flex: 1; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; }
  .box h3 { margin: 0 0 4px; font-size: 10px; text-transform: uppercase; letter-spacing: 1px; color: #64748b; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
  th { background: #f1f5f9; font-size: 10px; text-transform: uppercase; letter-spacing: .5px; }
  td.r, th.r { text-align: right; }
  tr.total td { font-weight: 800; background: #f8fafc; }
  .words { margin-top: 8px; font-weight: 700; }
  .sign { display: flex; justify-content: space-between; margin-top: 40px; }
  .sign div { width: 40%; border-top: 1px solid #94a3b8; padding-top: 4px; text-align: center; font-size: 11px; }
  .foot { margin-top: 18px; text-align: center; font-size: 10px; color: #64748b; }
  .void { position: absolute; top: 40%; left: 0; right: 0; text-align: center; font-size: 90px; font-weight: 900; color: rgba(225, 29, 72, .15); transform: rotate(-20deg); pointer-events: none; }
  .pagebreak { page-break-after: always; }
`;

const printHtml = (title, body) => {
  const w = window.open('', '_blank', 'width=860,height=1000');
  if (!w) {
    window.alert('Please allow pop-ups for this site to print.');
    return;
  }
  w.document.open();
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PRINT_CSS}</style></head><body>${body}</body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => { try { w.print(); } catch { /* user can print manually */ } }, 300);
};

/** One receipt / tax invoice as HTML (from GET /payments/:id/receipt) */
const receiptHtml = (r) => {
  const p = r.payment;
  const tax = r.isTaxInvoice;
  const b = r.branch;
  const rows = tax
    ? `<tr><th>Description</th><th>SAC</th><th class="r">Taxable value</th><th class="r">CGST ${esc(r.gst.cgstRate)}%</th><th class="r">SGST ${esc(r.gst.sgstRate)}%</th><th class="r">Total</th></tr>
       <tr><td>Course fee: ${esc(r.course)}</td><td>${esc(r.gst.sac)}</td><td class="r">${money2(r.gst.taxable)}</td><td class="r">${money2(r.gst.cgst)}</td><td class="r">${money2(r.gst.sgst)}</td><td class="r">${money2(r.amount)}</td></tr>
       <tr class="total"><td colspan="2">Total</td><td class="r">${money2(r.gst.taxable)}</td><td class="r">${money2(r.gst.cgst)}</td><td class="r">${money2(r.gst.sgst)}</td><td class="r">${money2(r.amount)}</td></tr>`
    : `<tr><th>Description</th><th class="r">Amount</th></tr>
       <tr><td>Course fee: ${esc(r.course)}</td><td class="r">${money2(r.amount)}</td></tr>
       <tr class="total"><td>Total received</td><td class="r">${money2(r.amount)}</td></tr>`;
  const fee = r.fee
    ? `<table><tr><th>Admission</th><th class="r">Total fee</th><th class="r">Paid till this receipt</th><th class="r">Balance after this receipt</th></tr>
       <tr><td>${esc(r.fee.admissionNo)}</td><td class="r">${rupees(r.fee.fee)}</td><td class="r">${rupees(r.fee.paidTillThis)}</td><td class="r">${rupees(r.fee.balanceAfterThis)}</td></tr></table>`
    : '';
  return `
  <div class="doc">
    ${p.status === 'cancelled' ? '<div class="void">CANCELLED</div>' : ''}
    <div class="top">
      <div>
        <div class="brand">${esc(b.title)}</div>
        <div class="muted small">${esc(b.address)}</div>
        <div class="muted small">${esc([b.phone, b.email].filter(Boolean).join(' · '))}</div>
        ${b.gstNo ? `<div class="small"><b>GSTIN:</b> ${esc(b.gstNo)}</div>` : ''}
      </div>
      <div class="title">
        <h1>${tax ? 'TAX INVOICE' : 'FEE RECEIPT'}</h1>
        <div class="small"><b>${tax ? 'Invoice' : 'Receipt'} No:</b> ${esc(p.receiptNo)}</div>
        <div class="small"><b>Date:</b> ${esc(fmtDate(p.paidOn))}</div>
        ${tax ? '<div class="small muted">Place of supply: Uttar Pradesh (09)</div>' : ''}
      </div>
    </div>
    <div class="grid">
      <div class="box">
        <h3>Received from</h3>
        <div><b>${esc(r.student.name)}</b></div>
        <div class="small">Student ID: ${esc(r.student.studentId || '—')}</div>
        ${r.student.phone ? `<div class="small">Mobile: ${esc(r.student.phone)}</div>` : ''}
        ${r.student.address ? `<div class="small">${esc(r.student.address)}</div>` : ''}
      </div>
      <div class="box">
        <h3>Payment</h3>
        <div class="small">Mode: <b>${esc(modeLabel(p.mode))}</b></div>
        ${p.reference ? `<div class="small">Reference: ${esc(p.reference)}</div>` : ''}
        <div class="small">Received by: ${esc(p.collectedByName || '—')}</div>
        ${p.status === 'cancelled' ? `<div class="small" style="color:#be123c"><b>Cancelled:</b> ${esc(p.cancelReason)}</div>` : ''}
      </div>
    </div>
    <table>${rows}</table>
    <div class="words">${esc(r.amountInWords)}</div>
    ${tax ? '<div class="small muted">Fee is inclusive of GST. Tax payable on reverse charge: No.</div>' : ''}
    ${fee ? `<div style="margin-top:12px">${fee}</div>` : ''}
    ${p.note ? `<div class="small" style="margin-top:8px">Note: ${esc(p.note)}</div>` : ''}
    <div class="sign"><div>Student signature</div><div>For ${esc(b.title)}<br/>Authorised signatory</div></div>
    <div class="foot">This is a computer generated ${tax ? 'invoice' : 'receipt'}. Fees once paid are subject to the institute's refund policy.</div>
  </div>`;
};

const printReceipt = async (id) => {
  const r = await financeModel.receipt(id);
  printHtml(r.payment.receiptNo, receiptHtml(r));
};

// ---------------------------------------------------------------------------
// Receipt preview (after collecting, or from the list)
// ---------------------------------------------------------------------------

function ReceiptModal({ paymentId, onClose }) {
  const [r, setR] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    financeModel.receipt(paymentId).then(setR).catch((e) => setError(e.message));
  }, [paymentId]);
  return (
    <Modal title={r ? `${r.isTaxInvoice ? 'Tax invoice' : 'Receipt'} ${r.payment.receiptNo}` : 'Receipt'} onClose={onClose} wide>
      {error && <Notice msg={{ type: 'error', text: error }} />}
      {!r && !error && <div className="py-8 text-center text-xs font-semibold text-slate-400">Loading receipt...</div>}
      {r && (
        <div className="space-y-3">
          {r.payment.status === 'cancelled' && <Notice msg={{ type: 'error', text: `Cancelled: ${r.payment.cancelReason}` }} />}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50">
              <div className="text-[10px] font-black uppercase text-slate-400">Student</div>
              <div className="font-black text-slate-900">{r.student.name}</div>
              <div className="font-semibold text-slate-500">{r.student.studentId} · {r.course}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50">
              <div className="text-[10px] font-black uppercase text-slate-400">{r.branch.title}</div>
              <div className="font-semibold text-slate-500">{fmtDate(r.payment.paidOn)} · {modeLabel(r.payment.mode)}{r.payment.reference ? ` · ${r.payment.reference}` : ''}</div>
              {r.branch.gstNo && <div className="font-semibold text-slate-500">GSTIN {r.branch.gstNo}</div>}
            </div>
          </div>
          <table className="w-full text-xs">
            <tbody>
              {r.isTaxInvoice && (
                <>
                  <tr><td className="py-1 text-slate-500 font-semibold">Taxable value</td><td className="text-right font-bold">{money2(r.gst.taxable)}</td></tr>
                  <tr><td className="py-1 text-slate-500 font-semibold">CGST @ {r.gst.cgstRate}%</td><td className="text-right font-bold">{money2(r.gst.cgst)}</td></tr>
                  <tr><td className="py-1 text-slate-500 font-semibold">SGST @ {r.gst.sgstRate}%</td><td className="text-right font-bold">{money2(r.gst.sgst)}</td></tr>
                </>
              )}
              <tr className="border-t border-slate-100"><td className="py-2 font-black">Amount received</td><td className="text-right font-black text-emerald-600 text-sm">{rupees(r.amount)}</td></tr>
            </tbody>
          </table>
          <div className="text-[11px] font-bold text-slate-600">{r.amountInWords}</div>
          {r.fee && (
            <div className="text-[11px] font-semibold text-slate-500">
              Total fee {rupees(r.fee.fee)} · Paid till this receipt {rupees(r.fee.paidTillThis)} · Balance {rupees(r.fee.balanceAfterThis)}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button className={btnGhost} onClick={onClose}>Close</button>
            <button className={btnPrimary} onClick={() => printHtml(r.payment.receiptNo, receiptHtml(r))}><Printer className="w-3.5 h-3.5" /> Print</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Collect fee
// ---------------------------------------------------------------------------

function CollectModal({ row, onClose, onDone }) {
  const [form, setForm] = useState({
    amount: String(row.nextDueAmount || row.balance || ''),
    mode: 'cash',
    reference: '',
    paidOn: istToday(),
    note: ''
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const amount = Number(form.amount || 0);
  const over = amount > row.balance;

  const submit = async (e) => {
    e.preventDefault();
    if (!amount || amount < 1) return setMsg({ type: 'error', text: 'Enter the amount received.' });
    if (over) return setMsg({ type: 'error', text: `Amount cannot be more than the balance (${rupees(row.balance)}).` });
    setSaving(true);
    setMsg(null);
    try {
      const res = await financeModel.collect({ admissionId: row.admissionId, ...form, amount });
      onDone(res.data);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Collect fee" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="p-3 rounded-xl bg-slate-50 text-xs">
          <div className="font-black text-slate-900">{row.studentName} <span className="text-slate-400 font-bold">({row.studentId})</span></div>
          <div className="font-semibold text-slate-500">{row.courseName} · {row.admissionNo} · {row.branchCode}</div>
          <div className="mt-2 grid grid-cols-3 gap-2 font-bold">
            <div>Fee<br /><span className="text-slate-900">{rupees(row.fee)}</span></div>
            <div>Paid<br /><span className="text-emerald-600">{rupees(row.paid)}</span></div>
            <div>Balance<br /><span className="text-rose-600">{rupees(row.balance)}</span></div>
          </div>
          {row.overdue > 0 && <div className="mt-2 text-rose-600 font-bold">Overdue: {rupees(row.overdue)}</div>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount received (₹, GST inclusive)" hint={row.nextDueAmount ? `Next installment: ${rupees(row.nextDueAmount)}` : ''}>
            <input type="number" min="1" step="1" max={row.balance} className={inputCls} value={form.amount} onChange={set('amount')} required />
          </Field>
          <Field label="Mode">
            <select className={inputCls} value={form.mode} onChange={set('mode')}>
              {PAYMENT_MODES.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
          </Field>
          <Field label={form.mode === 'cheque' ? 'Cheque number' : 'Reference (UTR / txn id)'}>
            <input className={inputCls} value={form.reference} onChange={set('reference')} maxLength={80} required={form.mode === 'cheque'} />
          </Field>
          <Field label="Date received">
            <input type="date" className={inputCls} value={form.paidOn} max={istToday()} onChange={set('paidOn')} />
          </Field>
        </div>
        <Field label="Note (optional)">
          <input className={inputCls} value={form.note} onChange={set('note')} maxLength={300} />
        </Field>
        {over && <Notice msg={{ type: 'error', text: `More than the balance (${rupees(row.balance)}).` }} />}
        <Notice msg={msg} />
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button type="submit" className={btnPrimary} disabled={saving || over}><IndianRupee className="w-3.5 h-3.5" /> {saving ? 'Saving...' : `Receive ${amount ? rupees(amount) : ''}`}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 1. FEES & PAYMENTS (dues)
// ---------------------------------------------------------------------------

function LateFeeSettingsModal({ onClose, onSaved }) {
  const [form, setForm] = useState({ enabled: false, graceDays: 3, mode: 'flat', amount: 0, maxPerInstallment: 0 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    systemModel.getSettings().then((data) => {
      if (data?.lateFee) setForm((f) => ({ ...f, ...data.lateFee }));
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await systemModel.updateSettings({ lateFee: form });
      onSaved();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
      setSaving(false);
    }
  };

  return (
    <Modal title="Late fee rule" onClose={onClose}>
      {loading ? <div className="text-xs font-semibold text-slate-400 py-4 text-center">Loading...</div> : (
        <form onSubmit={submit} className="space-y-3">
          <p className="text-xs font-semibold text-slate-500">A charge applied to any installment still unpaid past its grace period. Applies to every branch.</p>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} className="w-4 h-4" />
            <span className="text-xs font-bold text-slate-700">Enable late fee</span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Grace days">
              <input type="number" min={0} max={90} className={inputCls} value={form.graceDays}
                onChange={(e) => setForm({ ...form, graceDays: Number(e.target.value) })} />
            </Field>
            <Field label="Mode">
              <select className={inputCls} value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}>
                <option value="flat">Flat ₹ per installment</option>
                <option value="percent">% of installment</option>
              </select>
            </Field>
            <Field label={form.mode === 'percent' ? 'Percent (%)' : 'Amount (₹)'}>
              <input type="number" min={0} className={inputCls} value={form.amount}
                onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} />
            </Field>
            {form.mode === 'percent' && (
              <Field label="Cap per installment (₹, 0 = none)">
                <input type="number" min={0} className={inputCls} value={form.maxPerInstallment}
                  onChange={(e) => setForm({ ...form, maxPerInstallment: Number(e.target.value) })} />
              </Field>
            )}
          </div>
          <Notice msg={msg} />
          <div className="flex justify-end gap-2">
            <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
            <button type="submit" className={btnPrimary} disabled={saving}>{saving ? 'Saving...' : 'Save rule'}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function FeesPaymentsView() {
  const { can } = useAuth();
  const canAdd = can('finance', 'add');
  const { multi, branches } = useBranches();
  const [branch, setBranch] = useState('');
  const [summary, setSummary] = useState(null);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [totals, setTotals] = useState(null);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('due'); // due | overdue | all
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [collectRow, setCollectRow] = useState(null);
  const [receiptId, setReceiptId] = useState(null);
  const [msg, setMsg] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [showLateFee, setShowLateFee] = useState(false);
  const LIMIT = 50;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [s, d] = await Promise.all([
        financeModel.summary({ branch }),
        financeModel.dues({ q, branch, page, limit: LIMIT, onlyDue: filter === 'due', overdue: filter === 'overdue' })
      ]);
      setSummary(s);
      setRows(d.data || []);
      setTotal(d.total || 0);
      setTotals(d.totals || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [q, branch, page, filter]);

  useEffect(() => { load(); }, [load]);
  useLive(load);
  useEffect(() => { setPage(1); }, [q, branch, filter]);

  const onCollected = (payment) => {
    setCollectRow(null);
    setMsg({ type: 'ok', text: `Fee of ${rupees(payment.amount)} received. Receipt ${payment.receiptNo}.` });
    setReceiptId(payment._id);
    load();
  };

  const onExport = async () => {
    setExporting(true);
    try {
      await financeModel.exportDues({ q, branch, onlyDue: filter === 'due', overdue: filter === 'overdue' });
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <Header title="Fees & Payments" subtitle="Fee dues of every approved admission. Collect a fee to issue a numbered receipt (GST invoice when the branch has a GST number)." onRefresh={load}>
        <BranchFilter multi={multi} branches={branches} value={branch} onChange={setBranch} />
        {canAdd && <button className={btnGhost} onClick={() => setShowLateFee(true)}><AlertTriangle className="w-3.5 h-3.5" /> Late fee rule</button>}
        <button className={btnGhost} onClick={onExport} disabled={exporting}><Download className="w-3.5 h-3.5" /> {exporting ? 'Exporting...' : 'Export CSV'}</button>
        {canAdd && <FeeRemindersButton />}
      </Header>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard icon={Wallet} tone="green" label="Collected today" value={summary ? rupees(summary.todayCollected) : '—'} sub={summary ? `${summary.todayCount} receipt(s)` : ''} />
        <StatCard icon={IndianRupee} tone="blue" label="Collected this month" value={summary ? rupees(summary.monthCollected) : '—'} />
        <StatCard icon={CalendarClock} tone="amber" label="Outstanding" value={summary ? rupees(summary.outstanding) : '—'} sub={summary ? `${summary.dueStudents} admission(s) with balance` : ''} />
        <StatCard icon={AlertTriangle} tone="rose" label="Overdue" value={summary ? rupees(summary.overdueAmount) : '—'} sub={summary ? `${summary.overdueCount} admission(s)` : ''} />
      </div>

      <Notice msg={msg} />

      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200/80 shadow-2xs">
          {[['due', 'Balance due'], ['overdue', 'Overdue'], ['all', 'All']].map(([k, label]) => (
            <button key={k} onClick={() => setFilter(k)} className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${filter === k ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{label}</button>
          ))}
        </div>
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, ID, mobile, admission no..." className="w-full pl-10 pr-4 py-2 rounded-2xl bg-white border border-slate-200 text-xs font-medium focus:outline-none focus:border-blue-500 shadow-2xs" />
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50/60">
              <tr>
                <th className={th}>Student</th>
                <th className={th}>Course</th>
                <th className={`${th} text-right`}>Fee</th>
                <th className={`${th} text-right`}>Paid</th>
                <th className={`${th} text-right`}>Balance</th>
                <th className={th}>Next due</th>
                <th className={`${th} text-right`}>Overdue</th>
                <th className={th}></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading || error || !rows.length ? (
                <TableState cols={8} loading={loading && !rows.length} error={error} empty={filter === 'overdue' ? 'No overdue fees.' : 'No fee dues found.'} />
              ) : rows.map((r) => (
                <tr key={r.admissionId} className="hover:bg-slate-50/60">
                  <td className={td}>
                    <div className="font-black text-slate-900">{r.studentName}</div>
                    <div className="text-[10px] text-slate-400">{r.studentId} · {r.phone} {multi ? `· ${r.branchCode}` : ''}</div>
                  </td>
                  <td className={td}>
                    <div>{r.courseName}</div>
                    <div className="text-[10px] text-slate-400">{r.admissionNo}{r.isFree ? ' · Free' : ''}</div>
                  </td>
                  <td className={`${td} text-right`}>{r.isFree ? <span className="text-violet-600 font-bold">Free</span> : rupees(r.fee)}</td>
                  <td className={`${td} text-right text-emerald-600`}>{rupees(r.paid)}</td>
                  <td className={`${td} text-right font-black ${r.balance > 0 ? 'text-slate-900' : 'text-emerald-600'}`}>{r.balance > 0 ? rupees(r.balance) : 'Paid'}</td>
                  <td className={td}>
                    {r.balance > 0 ? (
                      <>
                        <div>{r.nextDueDate ? fmtDate(r.nextDueDate) : 'No date'}</div>
                        <div className="text-[10px] text-slate-400">{rupees(r.nextDueAmount)}</div>
                      </>
                    ) : '—'}
                  </td>
                  <td className={`${td} text-right`}>
                    {r.overdue > 0 ? <span className="px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 font-black">{rupees(r.overdue)}</span> : '—'}
                    {r.lateFee > 0 && <div className="text-[10px] text-rose-500 font-bold mt-0.5">incl. {rupees(r.lateFee)} late fee</div>}
                  </td>
                  <td className={`${td} text-right`}>
                    {canAdd && r.balance > 0 && (
                      <button className={btnPrimary} onClick={() => setCollectRow(r)}><IndianRupee className="w-3.5 h-3.5" /> Collect</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            {totals && rows.length > 0 && (
              <tfoot className="bg-slate-50/60">
                <tr>
                  <td className={`${td} font-black`} colSpan={2}>Total ({total})</td>
                  <td className={`${td} text-right font-black`}>{rupees(totals.fee)}</td>
                  <td className={`${td} text-right font-black text-emerald-600`}>{rupees(totals.paid)}</td>
                  <td className={`${td} text-right font-black`}>{rupees(totals.balance)}</td>
                  <td className={td}></td>
                  <td className={`${td} text-right font-black text-rose-600`}>{rupees(totals.overdue)}</td>
                  <td className={td}></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <Pager page={page} total={total} limit={LIMIT} onPage={setPage} />
      </div>

      {collectRow && <CollectModal row={collectRow} onClose={() => setCollectRow(null)} onDone={onCollected} />}
      {receiptId && <ReceiptModal paymentId={receiptId} onClose={() => setReceiptId(null)} />}
      {showLateFee && (
        <LateFeeSettingsModal
          onClose={() => setShowLateFee(false)}
          onSaved={() => { setShowLateFee(false); setMsg({ type: 'ok', text: 'Late fee rule saved.' }); load(); }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. RECEIPTS
// ---------------------------------------------------------------------------

function CancelModal({ payment, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [refunded, setRefunded] = useState(false);
  const [refundMode, setRefundMode] = useState('cash');
  const [refundAmount, setRefundAmount] = useState(payment.amount);
  const [refundReference, setRefundReference] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    if (reason.trim().length < 3) return setMsg({ type: 'error', text: 'Write why this receipt is being cancelled.' });
    if (refunded && refundMode === 'cheque' && !refundReference.trim()) return setMsg({ type: 'error', text: 'Enter the cheque number.' });
    setSaving(true);
    try {
      await financeModel.cancel(payment._id, reason.trim(), refunded ? { refunded: true, refundMode, refundAmount, refundReference: refundReference.trim() } : { refunded: false });
      onDone(`Receipt ${payment.receiptNo} cancelled.${refunded ? ` ${rupees(refundAmount)} refund recorded.` : " The amount is back in the student's balance."}`);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
      setSaving(false);
    }
  };
  return (
    <Modal title={`Cancel receipt ${payment.receiptNo}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="p-3 rounded-xl bg-rose-50 text-xs font-semibold text-rose-700">
          {payment.studentName} · {rupees(payment.amount)} · {fmtDate(payment.paidOn)}. The receipt stays in the records marked as cancelled and the amount is added back to the balance.
        </div>
        <Field label="Reason">
          <textarea className={inputCls} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} required />
        </Field>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={refunded} onChange={(e) => setRefunded(e.target.checked)} className="w-4 h-4" />
          <span className="text-xs font-bold text-slate-700">Money was actually paid back to the student</span>
        </label>
        {refunded && (
          <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50">
            <Field label="Refund amount (₹)">
              <input type="number" min={1} max={payment.amount} className={inputCls} value={refundAmount} onChange={(e) => setRefundAmount(Number(e.target.value))} />
            </Field>
            <Field label="Refunded via">
              <select className={inputCls} value={refundMode} onChange={(e) => setRefundMode(e.target.value)}>
                {PAYMENT_MODES.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              </select>
            </Field>
            <div className="col-span-2">
              <Field label={refundMode === 'cheque' ? 'Cheque number' : 'Reference (optional)'}>
                <input className={inputCls} value={refundReference} onChange={(e) => setRefundReference(e.target.value)} maxLength={80} />
              </Field>
            </div>
          </div>
        )}
        <Notice msg={msg} />
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>Keep receipt</button>
          <button type="submit" className={btnDanger} disabled={saving}><Ban className="w-3.5 h-3.5" /> {saving ? 'Cancelling...' : 'Cancel receipt'}</button>
        </div>
      </form>
    </Modal>
  );
}

export function ReceiptsView() {
  const { can } = useAuth();
  const canCancel = can('finance', 'delete');
  const { multi, branches } = useBranches();
  const [filters, setFilters] = useState({ from: monthStart(), to: istToday(), mode: '', status: '', branch: '' });
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ data: [], total: 0, totals: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [viewId, setViewId] = useState(null);
  const [cancelRow, setCancelRow] = useState(null);
  const [msg, setMsg] = useState(null);
  const LIMIT = 50;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await financeModel.payments({ ...filters, q, page, limit: LIMIT }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters, q, page]);
  useEffect(() => { load(); }, [load]);
  useLive(load);
  useEffect(() => { setPage(1); }, [filters, q]);
  const setF = (k) => (e) => setFilters((f) => ({ ...f, [k]: typeof e === 'string' ? e : e.target.value }));

  const doPrint = async (id) => {
    try { await printReceipt(id); } catch (err) { setMsg({ type: 'error', text: err.message }); }
  };

  const rows = data.data || [];
  return (
    <div className="space-y-6">
      <Header title="Receipts" subtitle="Every fee received, with its receipt number. Print a copy or cancel a wrong entry (with a reason)." onRefresh={load} />

      <div className="flex flex-wrap items-end gap-2 bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
        <Field label="From"><input type="date" className={filterCls + ' mt-1 block'} value={filters.from} onChange={setF('from')} /></Field>
        <Field label="To"><input type="date" className={filterCls + ' mt-1 block'} value={filters.to} onChange={setF('to')} /></Field>
        <Field label="Mode">
          <select className={filterCls + ' mt-1 block'} value={filters.mode} onChange={setF('mode')}>
            <option value="">All modes</option>
            {PAYMENT_MODES.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>
        </Field>
        <Field label="Status">
          <select className={filterCls + ' mt-1 block'} value={filters.status} onChange={setF('status')}>
            <option value="">All</option>
            <option value="valid">Valid</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </Field>
        {multi && branches.length > 1 && <Field label="Branch"><div className="mt-1"><BranchFilter multi={multi} branches={branches} value={filters.branch} onChange={setF('branch')} /></div></Field>}
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Receipt no, student, reference..." className={`${filterCls} w-full pl-9`} />
        </div>
      </div>

      {data.totals && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon={Receipt} label="Valid receipts" value={data.totals.count} />
          <StatCard icon={Wallet} tone="green" label="Amount received" value={rupees(data.totals.amount)} />
          <StatCard icon={FileText} tone="violet" label="Taxable value" value={money2(data.totals.taxable)} />
          <StatCard icon={IndianRupee} tone="amber" label="GST (CGST + SGST)" value={money2(data.totals.cgst + data.totals.sgst)} />
        </div>
      )}

      <Notice msg={msg} />

      <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50/60">
              <tr>
                <th className={th}>Receipt</th>
                <th className={th}>Date</th>
                <th className={th}>Student</th>
                <th className={th}>Course</th>
                <th className={th}>Mode</th>
                <th className={`${th} text-right`}>Amount</th>
                <th className={th}>Status</th>
                <th className={th}></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading || error || !rows.length ? (
                <TableState cols={8} loading={loading && !rows.length} error={error} empty="No receipts in this period." />
              ) : rows.map((p) => (
                <tr key={p._id} className={`hover:bg-slate-50/60 ${p.status === 'cancelled' ? 'opacity-60' : ''}`}>
                  <td className={td}>
                    <button className="font-black text-blue-600 hover:underline cursor-pointer" onClick={() => setViewId(p._id)}>{p.receiptNo}</button>
                    {p.gstRate > 0 && <div className="text-[10px] text-slate-400">GST {p.gstRate}%</div>}
                  </td>
                  <td className={td}>{fmtDate(p.paidOn)}</td>
                  <td className={td}>
                    <div className="font-bold text-slate-900">{p.studentName}</div>
                    <div className="text-[10px] text-slate-400">{p.studentId}{multi ? ` · ${p.branchCode}` : ''}</div>
                  </td>
                  <td className={td}>{p.courseName}</td>
                  <td className={td}>
                    {modeLabel(p.mode)}
                    {p.reference && <div className="text-[10px] text-slate-400">{p.reference}</div>}
                  </td>
                  <td className={`${td} text-right font-black`}>{rupees(p.amount)}</td>
                  <td className={td}>
                    {p.status === 'valid'
                      ? <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 font-bold text-[10px]">Valid</span>
                      : <span className="px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 font-bold text-[10px]" title={p.cancelReason}>Cancelled</span>}
                  </td>
                  <td className={`${td} text-right`}>
                    <div className="flex justify-end gap-1.5">
                      <button className={btnGhost} onClick={() => doPrint(p._id)} title="Print"><Printer className="w-3.5 h-3.5" /></button>
                      {canCancel && p.status === 'valid' && (
                        <button className={btnGhost} onClick={() => setCancelRow(p)} title="Cancel receipt"><Ban className="w-3.5 h-3.5 text-rose-600" /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager page={page} total={data.total} limit={LIMIT} onPage={setPage} />
      </div>

      {viewId && <ReceiptModal paymentId={viewId} onClose={() => setViewId(null)} />}
      {cancelRow && (
        <CancelModal
          payment={cancelRow}
          onClose={() => setCancelRow(null)}
          onDone={(text) => { setCancelRow(null); setMsg({ type: 'ok', text }); load(); }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. GST INVOICES
// ---------------------------------------------------------------------------

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const downloadCsv = (name, rows) => {
  const csv = '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const monthLabel = (ym) => new Date(`${ym}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const twelveMonthsAgo = () => {
  const [y, m] = istToday().slice(0, 7).split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 12, 1));
  return d.toISOString().slice(0, 10);
};

export function InvoicesView() {
  const { multi, branches } = useBranches();
  const [month, setMonth] = useState(istToday().slice(0, 7));
  const [branch, setBranch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ data: [], total: 0, totals: null });
  const [report, setReport] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState(null);
  const [exporting, setExporting] = useState(false);
  const LIMIT = 50;
  const range = useMemo(() => ({ from: `${month}-01`, to: monthEnd(month) }), [month]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [inv, rep] = await Promise.all([
        financeModel.payments({ ...range, branch, gst: true, status: 'valid', page, limit: LIMIT }),
        financeModel.gstReport({ from: twelveMonthsAgo(), to: istToday(), branch })
      ]);
      setData(inv);
      setReport(rep);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [range, branch, page]);
  useEffect(() => { load(); }, [load]);
  useLive(load);
  useEffect(() => { setPage(1); }, [month, branch]);

  const exportMonth = async () => {
    setExporting(true);
    try {
      const all = await financeModel.allPayments({ ...range, branch, gst: true, status: 'valid' });
      const rows = [['Invoice No', 'Date', 'Branch', 'GSTIN', 'Student ID', 'Student', 'Course', 'Mode', 'Taxable', 'CGST', 'SGST', 'Total']];
      all.forEach((p) => rows.push([p.receiptNo, new Date(p.paidOn).toLocaleDateString('en-IN'), p.branchCode, p.gstNo, p.studentId, p.studentName, p.courseName, modeLabel(p.mode), p.taxableAmount.toFixed(2), p.cgst.toFixed(2), p.sgst.toFixed(2), p.amount.toFixed(2)]));
      const t = data.totals || { taxable: 0, cgst: 0, sgst: 0, amount: 0 };
      rows.push(['TOTAL', '', '', '', '', '', '', '', t.taxable.toFixed(2), t.cgst.toFixed(2), t.sgst.toFixed(2), Number(t.amount).toFixed(2)]);
      downloadCsv(`gst-invoices-${month}${branch ? `-${branch}` : ''}.csv`, rows);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setExporting(false);
    }
  };

  const exportReport = () => {
    const rows = [['Month', 'Branch', 'GSTIN', 'Invoices', 'Taxable', 'CGST', 'SGST', 'Total GST', 'Total']];
    report.forEach((r) => rows.push([r.month, r.branchCode, r.gstNo, r.count, r.taxable.toFixed(2), r.cgst.toFixed(2), r.sgst.toFixed(2), (r.cgst + r.sgst).toFixed(2), Number(r.amount).toFixed(2)]));
    downloadCsv(`gst-monthly-report${branch ? `-${branch}` : ''}.csv`, rows);
  };

  const printAllMonth = async () => {
    setExporting(true);
    try {
      const all = await financeModel.allPayments({ ...range, branch, gst: true, status: 'valid' });
      if (!all.length) return setMsg({ type: 'error', text: 'No invoices in this month.' });
      if (all.length > 100) return setMsg({ type: 'error', text: 'Too many invoices to print at once (over 100). Pick a branch or print one by one.' });
      const docs = await Promise.all(all.map((p) => financeModel.receipt(p._id)));
      printHtml(`GST invoices ${month}`, docs.map((d, i) => `<div class="${i < docs.length - 1 ? 'pagebreak' : ''}">${receiptHtml(d)}</div>`).join(''));
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setExporting(false);
    }
  };

  const rows = data.data || [];
  const t = data.totals;
  return (
    <div className="space-y-6">
      <Header title="GST Invoices" subtitle="Tax invoices for fees received at branches with a GST number (18% inclusive, split into CGST 9% + SGST 9%)." onRefresh={load}>
        <BranchFilter multi={multi} branches={branches} value={branch} onChange={setBranch} />
      </Header>

      <div className="flex flex-wrap items-end gap-2 bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
        <Field label="Month"><input type="month" className={filterCls + ' mt-1 block'} value={month} max={istToday().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} /></Field>
        <div className="flex-1" />
        <button className={btnGhost} onClick={printAllMonth} disabled={exporting || !rows.length}><Printer className="w-3.5 h-3.5" /> Print month</button>
        <button className={btnGhost} onClick={exportMonth} disabled={exporting || !rows.length}><Download className="w-3.5 h-3.5" /> {exporting ? 'Working...' : 'Invoices CSV'}</button>
      </div>

      {t && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon={FileText} label={`Invoices · ${monthLabel(month)}`} value={t.count} />
          <StatCard icon={Wallet} tone="violet" label="Taxable value" value={money2(t.taxable)} />
          <StatCard icon={IndianRupee} tone="amber" label="CGST" value={money2(t.cgst)} />
          <StatCard icon={IndianRupee} tone="amber" label="SGST" value={money2(t.sgst)} />
        </div>
      )}

      <Notice msg={msg} />

      <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50/60">
              <tr>
                <th className={th}>Invoice</th>
                <th className={th}>Date</th>
                <th className={th}>Student</th>
                <th className={th}>GSTIN (branch)</th>
                <th className={`${th} text-right`}>Taxable</th>
                <th className={`${th} text-right`}>CGST</th>
                <th className={`${th} text-right`}>SGST</th>
                <th className={`${th} text-right`}>Total</th>
                <th className={th}></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading || error || !rows.length ? (
                <TableState cols={9} loading={loading && !rows.length} error={error} empty="No GST invoices in this month. Invoices are made only at branches with a GST number." />
              ) : rows.map((p) => (
                <tr key={p._id} className="hover:bg-slate-50/60">
                  <td className={`${td} font-black text-slate-900`}>{p.receiptNo}</td>
                  <td className={td}>{fmtDate(p.paidOn)}</td>
                  <td className={td}>
                    <div className="font-bold text-slate-900">{p.studentName}</div>
                    <div className="text-[10px] text-slate-400">{p.studentId} · {p.courseName}</div>
                  </td>
                  <td className={td}>{p.gstNo}<div className="text-[10px] text-slate-400">{p.branchCode}</div></td>
                  <td className={`${td} text-right`}>{money2(p.taxableAmount)}</td>
                  <td className={`${td} text-right`}>{money2(p.cgst)}</td>
                  <td className={`${td} text-right`}>{money2(p.sgst)}</td>
                  <td className={`${td} text-right font-black`}>{rupees(p.amount)}</td>
                  <td className={`${td} text-right`}>
                    <button className={btnGhost} onClick={() => printReceipt(p._id).catch((e) => setMsg({ type: 'error', text: e.message }))} title="Print tax invoice"><Printer className="w-3.5 h-3.5" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager page={page} total={data.total} limit={LIMIT} onPage={setPage} />
      </div>

      <div className={`${card} overflow-hidden`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-black text-slate-900">Monthly GST report</h3>
            <p className="text-[11px] font-semibold text-slate-500">Last 12 months, per branch GSTIN. Use this for GSTR-1 / GSTR-3B.</p>
          </div>
          <button className={btnGhost} onClick={exportReport} disabled={!report.length}><Download className="w-3.5 h-3.5" /> Report CSV</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-50/60">
              <tr>
                <th className={th}>Month</th>
                <th className={th}>Branch / GSTIN</th>
                <th className={`${th} text-right`}>Invoices</th>
                <th className={`${th} text-right`}>Taxable</th>
                <th className={`${th} text-right`}>CGST</th>
                <th className={`${th} text-right`}>SGST</th>
                <th className={`${th} text-right`}>Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!report.length ? (
                <TableState cols={7} loading={loading} empty="No GST collected in the last 12 months." />
              ) : report.map((r) => (
                <tr key={`${r.month}-${r.branchCode}-${r.gstNo}`} className={`hover:bg-slate-50/60 cursor-pointer ${r.month === month ? 'bg-blue-50/50' : ''}`} onClick={() => setMonth(r.month)}>
                  <td className={`${td} font-bold`}>{monthLabel(r.month)}</td>
                  <td className={td}>{r.branchCode}<div className="text-[10px] text-slate-400">{r.gstNo}</div></td>
                  <td className={`${td} text-right`}>{r.count}</td>
                  <td className={`${td} text-right`}>{money2(r.taxable)}</td>
                  <td className={`${td} text-right`}>{money2(r.cgst)}</td>
                  <td className={`${td} text-right`}>{money2(r.sgst)}</td>
                  <td className={`${td} text-right font-black`}>{rupees(r.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. EXPENSES
// ---------------------------------------------------------------------------

function AddExpenseModal({ multi, branches, onClose, onDone }) {
  const [form, setForm] = useState({ category: '', amount: '', mode: 'cash', paidOn: istToday(), note: '', billUrl: '', branchCode: '' });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await financeModel.addExpense({ ...form, amount: Number(form.amount) });
      onDone();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
      setSaving(false);
    }
  };
  return (
    <Modal title="Add expense" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {EXPENSE_CATEGORIES.map((c) => (
            <button type="button" key={c} onClick={() => setForm((f) => ({ ...f, category: c }))} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border ${form.category === c ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>{c}</button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">
            <input className={inputCls} list="fin-exp-cats" value={form.category} onChange={set('category')} maxLength={60} required />
            <datalist id="fin-exp-cats">{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c} />)}</datalist>
          </Field>
          <Field label="Amount (₹)">
            <input type="number" min="1" step="1" className={inputCls} value={form.amount} onChange={set('amount')} required />
          </Field>
          <Field label="Paid by">
            <select className={inputCls} value={form.mode} onChange={set('mode')}>
              {PAYMENT_MODES.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
          </Field>
          <Field label="Date">
            <input type="date" className={inputCls} value={form.paidOn} max={istToday()} onChange={set('paidOn')} />
          </Field>
          {multi && branches.length > 0 && (
            <Field label="Branch">
              <select className={inputCls} value={form.branchCode} onChange={set('branchCode')}>
                <option value="">Default branch</option>
                {branches.filter((b) => b.code).map((b) => <option key={b.code} value={b.code}>{b.title} ({b.code})</option>)}
              </select>
            </Field>
          )}
          <Field label="Bill link (optional)">
            <input className={inputCls} value={form.billUrl} onChange={set('billUrl')} placeholder="https://..." maxLength={500} />
          </Field>
        </div>
        <Field label="Note (optional)">
          <input className={inputCls} value={form.note} onChange={set('note')} maxLength={300} placeholder="e.g. December rent, vendor name" />
        </Field>
        <Notice msg={msg} />
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button type="submit" className={btnPrimary} disabled={saving}><Plus className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Add expense'}</button>
        </div>
      </form>
    </Modal>
  );
}

export function ExpensesView() {
  const { can } = useAuth();
  const canAdd = can('finance', 'add');
  const canDelete = can('finance', 'delete');
  const { multi, branches } = useBranches();
  const [filters, setFilters] = useState({ from: monthStart(), to: istToday(), branch: '', category: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ data: [], total: 0, totals: null });
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [msg, setMsg] = useState(null);
  const LIMIT = 50;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ex, s] = await Promise.all([
        financeModel.expenses({ ...filters, page, limit: LIMIT }),
        financeModel.summary({ from: filters.from, to: filters.to, branch: filters.branch })
      ]);
      setData(ex);
      setSummary(s);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters, page]);
  useEffect(() => { load(); }, [load]);
  useLive(load);
  useEffect(() => { setPage(1); }, [filters]);
  const setF = (k) => (e) => setFilters((f) => ({ ...f, [k]: typeof e === 'string' ? e : e.target.value }));

  const remove = async (row) => {
    setDeleting(row._id);
    try {
      await financeModel.deleteExpense(row._id);
      setMsg({ type: 'ok', text: `Expense deleted (${row.category}, ${rupees(row.amount)}).` });
      load();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setDeleting(null);
    }
  };

  const rows = data.data || [];
  const byCat = data.totals?.byCategory || [];
  const maxCat = Math.max(1, ...byCat.map((c) => c.amount));
  return (
    <div className="space-y-6">
      <Header title="Expenses" subtitle="Money going out of the branch: rent, salary, bills, marketing and more." onRefresh={load}>
        {canAdd && <button className={btnPrimary} onClick={() => setAdding(true)}><Plus className="w-3.5 h-3.5" /> Add expense</button>}
      </Header>

      <div className="flex flex-wrap items-end gap-2 bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs">
        <Field label="From"><input type="date" className={filterCls + ' mt-1 block'} value={filters.from} onChange={setF('from')} /></Field>
        <Field label="To"><input type="date" className={filterCls + ' mt-1 block'} value={filters.to} onChange={setF('to')} /></Field>
        <Field label="Category">
          <select className={filterCls + ' mt-1 block'} value={filters.category} onChange={setF('category')}>
            <option value="">All</option>
            {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
        {multi && branches.length > 1 && <Field label="Branch"><div className="mt-1"><BranchFilter multi={multi} branches={branches} value={filters.branch} onChange={setF('branch')} /></div></Field>}
      </div>

      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon={Wallet} tone="green" label="Fees collected" value={rupees(summary.collected)} sub={`${summary.from} → ${summary.to}`} />
          <StatCard icon={Receipt} tone="rose" label="Expenses" value={rupees(summary.expenses)} />
          <StatCard icon={IndianRupee} tone={summary.net >= 0 ? 'blue' : 'rose'} label="Net (income − expense)" value={rupees(summary.net)} />
          <StatCard icon={CalendarClock} tone="amber" label="Outstanding fees" value={rupees(summary.outstanding)} />
        </div>
      )}

      <Notice msg={msg} />

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50/60">
                <tr>
                  <th className={th}>Date</th>
                  <th className={th}>Category</th>
                  <th className={th}>Note</th>
                  <th className={th}>Mode</th>
                  <th className={`${th} text-right`}>Amount</th>
                  <th className={th}></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading || error || !rows.length ? (
                  <TableState cols={6} loading={loading && !rows.length} error={error} empty="No expenses in this period." />
                ) : rows.map((e) => (
                  <tr key={e._id} className="hover:bg-slate-50/60">
                    <td className={td}>{fmtDate(e.paidOn)}</td>
                    <td className={td}>
                      <div className="font-bold text-slate-900">{e.category}</div>
                      <div className="text-[10px] text-slate-400">{e.addedByName}{multi ? ` · ${e.branchCode}` : ''}</div>
                    </td>
                    <td className={td}>
                      {e.note || '—'}
                      {e.billUrl && <div><a href={e.billUrl} target="_blank" rel="noreferrer noopener" className="text-[10px] text-blue-600 hover:underline">View bill</a></div>}
                    </td>
                    <td className={td}>{modeLabel(e.mode)}</td>
                    <td className={`${td} text-right font-black`}>{rupees(e.amount)}</td>
                    <td className={`${td} text-right`}>
                      {(e.source === 'salary' || e.source === 'advance') ? (
                        <span className="text-[10px] font-bold text-slate-400" title="Added by the Salary screen. Delete the payment there.">From salary</span>
                      ) : canDelete && (
                        <button
                          className={btnGhost}
                          disabled={deleting === e._id}
                          onClick={() => { if (window.confirm(`Delete this expense (${e.category}, ${rupees(e.amount)})? This cannot be undone.`)) remove(e); }}
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={page} total={data.total} limit={LIMIT} onPage={setPage} />
        </div>

        <div className={`${card} p-5 space-y-3 h-fit`}>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-slate-900">By category</h3>
            <span className="text-xs font-black text-slate-900">{rupees(data.totals?.amount || 0)}</span>
          </div>
          {!byCat.length && <div className="text-xs font-semibold text-slate-400">Nothing yet.</div>}
          {byCat.map((c) => (
            <div key={c.category}>
              <div className="flex justify-between text-xs font-bold text-slate-700">
                <span>{c.category} <span className="text-slate-400">({c.count})</span></span>
                <span>{rupees(c.amount)}</span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full bg-blue-500 rounded-full" style={{ width: `${(c.amount / maxCat) * 100}%` }} />
              </div>
            </div>
          ))}
          {summary?.branches && summary.branches.length > 1 && (
            <div className="pt-3 border-t border-slate-100">
              <h4 className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-2">Branch-wise</h4>
              {summary.branches.map((b) => (
                <div key={b.branchCode || 'none'} className="flex justify-between text-xs font-semibold text-slate-600 py-0.5">
                  <span className="font-bold">{b.branchCode || '—'}</span>
                  <span>In {rupees(b.collected)} · Out {rupees(b.expenses)} · <b className={b.net >= 0 ? 'text-emerald-600' : 'text-rose-600'}>{rupees(b.net)}</b></span>
                </div>
              ))}
            </div>
          )}
          <div className="pt-2 text-[10px] font-semibold text-slate-400 flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> Every add / delete is saved in the audit log.</div>
        </div>
      </div>

      {adding && (
        <AddExpenseModal
          multi={multi}
          branches={branches}
          onClose={() => setAdding(false)}
          onDone={() => { setAdding(false); setMsg({ type: 'ok', text: 'Expense added.' }); load(); }}
        />
      )}
    </div>
  );
}
