/**
 * ============================================================================
 * VIEW: COUNSELLING & ADMISSION (AdmissionViews.jsx)
 * ============================================================================
 * Counsellor fills the admission form (student, course, batch, fee plan) →
 * status "pending" → another staff member approves → student is admitted,
 * added to the batch and sees it on the website "My Batch" page.
 * The backend enforces every rule; buttons are only hidden here.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus, X, RefreshCw, Search, Check, Ban, Trash2, Save, UserCheck, GraduationCap, IndianRupee, CalendarDays, Pencil, XCircle
} from 'lucide-react';
import { admissionModel } from '../models/admissionModel';
import { batchModel } from '../models/batchModel';
import { useAuth } from '../context/AuthContext';
import { realtimeAdminService } from '../services/realtimeAdminService';
import CoursePicker from '../components/CoursePicker';
import { WelcomeButton } from './MessagingViews';

const STATUS_LABELS = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  completed: 'Completed'
};
const STATUS_STYLES = {
  pending: 'bg-amber-50 text-amber-700',
  approved: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-rose-50 text-rose-700',
  cancelled: 'bg-slate-100 text-slate-600',
  completed: 'bg-violet-50 text-violet-700'
};

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const todayKey = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const toKey = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
const num = (v) => Math.max(0, Math.round(Number(String(v ?? '').replace(/[^0-9.]/g, '')) || 0));

const inputCls = 'mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:border-blue-500';
const btnPrimary = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer';
const btnGhost = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer disabled:opacity-50';
const btnDanger = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer';
const btnOk = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer';
const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs';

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

function Modal({ title, onClose, children, wide, headerSlot }) {
  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" onMouseDown={onClose}>
      <div className={`${card} w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} max-h-[90vh] overflow-y-auto p-5`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 mb-4">
          <h3 className="text-sm font-black text-slate-900 dark:text-white shrink-0">{title}</h3>
          {headerSlot && <div className="flex-1 min-w-0 max-w-sm ml-auto">{headerSlot}</div>}
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

// ---------------------------------------------------------------------------
// STUDENT PICKER (branch-scoped search)
// ---------------------------------------------------------------------------
function NewStudentInline({ seed = '', onCreated, onCancel }) {
  const digits = seed.replace(/[^0-9]/g, '');
  const [name, setName] = useState(digits.length >= 6 ? '' : seed.trim());
  const [phone, setPhone] = useState(digits.length >= 6 ? digits.slice(-10) : '');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    setErr('');
    if (name.trim().length < 2) return setErr('Enter the student name');
    if (!/^[6-9]d{9}$/.test(phone)) return setErr('Enter a valid 10-digit mobile number');
    setBusy(true);
    try {
      const res = await admissionModel.addStudent({ name: name.trim(), phone, email: email.trim() });
      onCreated(res.data, res.message);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-2 p-3 rounded-xl border border-blue-200 bg-blue-50/50 space-y-2">
      <div className="text-[11px] font-black text-slate-700">New student (walk-in)</div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" className={inputCls + ' !mt-0'} autoFocus />
        <input value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^0-9]/g, '').slice(0, 10))} inputMode="numeric" placeholder="10-digit mobile" className={inputCls + ' !mt-0'} />
        <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email (optional)" className={inputCls + ' !mt-0'} />
      </div>
      {err && <div className="text-[11px] font-bold text-rose-600">{err}</div>}
      <div className="flex items-center gap-2">
        <button type="button" onClick={save} disabled={busy} className={btnPrimary + ' whitespace-nowrap shrink-0'}><Plus className="w-3.5 h-3.5" /> {busy ? 'Adding…' : 'Add student'}</button>
        <button type="button" onClick={onCancel} className={btnGhost + ' shrink-0'}>Cancel</button>
        <span className="text-[10px] font-semibold text-slate-500">Same mobile number = same student. The student can later log in on the website with this number.</span>
      </div>
    </div>
  );
}

function StudentPicker({ value, onChange, q = '' }) {
  const { can } = useAuth();
  const [adding, setAdding] = useState(false);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (value) return undefined;
    let alive = true;
    const t = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const list = await admissionModel.searchStudents(q.trim());
        if (alive) setItems(list);
      } catch (e) {
        if (alive) setError(e.message);
      } finally {
        if (alive) setLoading(false);
      }
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [q, value]);

  if (value) {
    return (
      <div className="mt-1 flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-blue-200 bg-blue-50/60">
        <div className="text-xs">
          <span className="font-black text-slate-900">{value.name}</span>
          <span className="ml-2 font-mono font-bold text-blue-700">{value.studentId || '—'}</span>
          <span className="ml-2 text-slate-500">+91 {value.phone} · {value.branchCode || '—'} · {value.status}</span>
        </div>
        <button type="button" onClick={() => onChange(null)} className="text-[11px] font-bold text-blue-700 hover:underline cursor-pointer">Change</button>
      </div>
    );
  }
  return (
    <div className="mt-1">
      <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-100 divide-y divide-slate-100">
        {loading && items.length === 0 ? (
          <div className="px-3 py-3 text-[11px] font-semibold text-slate-400">Searching…</div>
        ) : error ? (
          <div className="px-3 py-3 text-[11px] font-bold text-rose-600">{error}</div>
        ) : items.length === 0 ? (
          <div className="px-3 py-3 text-[11px] font-semibold text-slate-400">No student found{q.trim() ? ` for "${q.trim()}"` : ''}. Add them below.</div>
        ) : items.map((s) => (
          <button type="button" key={s.id} onClick={() => onChange(s)} disabled={!s.isActive} className="w-full text-left px-3 py-2 text-xs hover:bg-blue-50 disabled:opacity-40 cursor-pointer">
            <span className="font-bold text-slate-900">{s.name}</span>
            <span className="ml-2 font-mono font-bold text-blue-700">{s.studentId || '—'}</span>
            <span className="ml-2 text-slate-500">+91 {s.phone} · {s.branchCode || '—'} · {s.status}{!s.isActive ? ' · blocked' : ''}</span>
          </button>
        ))}
      </div>
      {can('admissions', 'add') && (adding ? (
        <NewStudentInline seed={q} onCancel={() => setAdding(false)} onCreated={(s) => { setAdding(false); onChange(s); }} />
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="mt-2 text-[11px] font-bold text-blue-700 hover:underline cursor-pointer flex items-center gap-1">
          <Plus className="w-3 h-3" /> New student (not registered on the website)
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// ADMISSION FORM (new + edit while pending)
// ---------------------------------------------------------------------------
function AdmissionForm({ existing, prefill, onClose, onSaved, feeOnly }) {
  const { can } = useAuth();
  const [student, setStudent] = useState(existing ? {
    id: existing.studentRef, name: existing.studentName, studentId: existing.studentId, phone: existing.phone, branchCode: existing.branchCode, status: existing.student?.status || ''
  } : (prefill?.student || null));
  const leadId = existing ? '' : (prefill?.leadId || '');
  const [studentQ, setStudentQ] = useState('');
  const [form, setForm] = useState(() => ({
    courseName: existing?.courseName || prefill?.courseName || '',
    batchId: existing?.batchId || '',
    durationMonths: existing?.durationMonths || '',
    feeTotal: existing?.feeTotal ?? '',
    discount: existing?.discount ?? '',
    isFree: Boolean(existing?.isFree),
    scholarshipNote: existing?.scholarshipNote || '',
    notes: existing?.notes || ''
  }));
  const [rows, setRows] = useState(() => (existing?.installments || []).map((i) => ({ dueDate: toKey(i.dueDate), amount: String(i.amount) })));
  const [batches, setBatches] = useState([]);
  const [batchMsg, setBatchMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);



  const branch = student?.branchCode || '';
  useEffect(() => {
    if (!student) { setBatches([]); return; }
    if (!can('batches', 'view')) { setBatchMsg('You do not have batch access; the batch can be picked later.'); return; }
    let alive = true;
    setBatchMsg('Loading batches…');
    batchModel.list({ branch, limit: 200 })
      .then((res) => {
        if (!alive) return;
        const open = (res.data || []).filter((b) => ['upcoming', 'running'].includes(b.status) && (!branch || b.branchCode === branch));
        setBatches(open);
        setBatchMsg(open.length ? '' : 'No open batch in this branch yet.');
      })
      .catch((e) => alive && setBatchMsg(e.message));
    return () => { alive = false; };
  }, [student, branch, can]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const feeFinal = form.isFree ? 0 : Math.max(0, num(form.feeTotal) - num(form.discount));
  const rowsTotal = rows.reduce((s, r) => s + num(r.amount), 0);
  const discountTooBig = num(form.discount) > num(form.feeTotal);
  const mismatch = !form.isFree && rows.length > 0 && rowsTotal !== feeFinal;

  const splitEqually = (n) => {
    if (!feeFinal || n < 1) return;
    const base = Math.floor(feeFinal / n);
    const start = new Date(`${todayKey()}T00:00:00Z`);
    setRows(Array.from({ length: n }, (_, i) => {
      const d = new Date(start);
      d.setUTCMonth(d.getUTCMonth() + i);
      return { dueDate: d.toISOString().slice(0, 10), amount: String(i === n - 1 ? feeFinal - base * (n - 1) : base) };
    }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setMsg(null);
    if (!feeOnly) {
      if (!student) return setMsg({ type: 'error', text: 'Please pick a student' });
      if (form.courseName.trim().length < 2) return setMsg({ type: 'error', text: 'Course name is required' });
    }
    if (discountTooBig) return setMsg({ type: 'error', text: 'Discount cannot be more than the total fee' });
    if (mismatch) return setMsg({ type: 'error', text: `Installments add up to ${rupees(rowsTotal)} but the final fee is ${rupees(feeFinal)}` });
    if (rows.some((r) => !r.dueDate || num(r.amount) <= 0)) return setMsg({ type: 'error', text: 'Every installment needs a due date and an amount' });

    const feePlan = {
      feeTotal: num(form.feeTotal),
      discount: num(form.discount),
      isFree: form.isFree,
      scholarshipNote: form.scholarshipNote,
      installments: form.isFree ? [] : rows.map((r) => ({ dueDate: r.dueDate, amount: num(r.amount) }))
    };
    const payload = feeOnly ? feePlan : {
      ...feePlan,
      courseName: form.courseName.trim(),
      batchId: form.batchId || null,
      durationMonths: Math.max(0, Math.round((parseFloat(form.durationMonths) || 0) * 2) / 2),
      notes: form.notes
    };
    setSaving(true);
    try {
      const res = feeOnly
        ? await admissionModel.adjustFee(existing.id, payload)
        : existing
          ? await admissionModel.update(existing.id, payload)
          : await admissionModel.create({ ...payload, studentRef: student.id, ...(leadId ? { leadId } : {}) });
      onSaved(res.message || 'Saved');
      onClose();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={feeOnly ? `Adjust fee plan — ${existing.admissionNo}` : existing ? `Edit ${existing.admissionNo}` : 'New admission (counselling form)'}
      onClose={onClose}
      wide
      headerSlot={existing ? null : (
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={studentQ}
            onChange={(e) => { setStudentQ(e.target.value); if (student) { setStudent(null); set('batchId', ''); } }}
            placeholder="Search student: name, ID (CG-…) or mobile"
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:border-blue-500 focus:bg-white"
            autoFocus
          />
        </div>
      )}
    >
      <form onSubmit={submit} className="space-y-4">
        {leadId && (
          <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-100 text-[11px] font-bold text-emerald-700">
            From lead {leadId}. When this admission is approved, the lead is marked Enrolled.
          </div>
        )}
        {feeOnly && (
          <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-100 text-[11px] font-bold text-amber-700">
            {student?.name} · {student?.studentId} · {form.courseName}. This admission is already approved — only the fee plan changes here. It can never be set below what's already paid.
          </div>
        )}
        {!feeOnly && (
          <Field label="Student" hint={existing ? 'Student cannot be changed. Cancel this admission and create a new one instead.' : 'Upar search bar mein naam, Student ID ya mobile likhein. Sirf aapki branch ke students dikhte hain.'}>
            {existing ? (
              <div className="mt-1 px-3 py-2 rounded-xl bg-slate-50 text-xs font-bold text-slate-800">{student?.name} · {student?.studentId}</div>
            ) : (
              <StudentPicker value={student} q={studentQ} onChange={(s) => { setStudent(s); set('batchId', ''); if (!s) setStudentQ(''); }} />
            )}
          </Field>
        )}

        {!feeOnly && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <div className="block">
                <span className="text-[11px] font-bold text-slate-500">Course</span>
                <CoursePicker value={form.courseName} onChange={(title, course) => setForm((f) => ({ ...f, courseName: title, durationMonths: course?.months ? String(course.months) : f.durationMonths }))} inputCls={inputCls} placeholder="Select a course" required />
              </div>
            </div>
            <Field label="Duration (months)">
              <input type="number" min="0" max="60" step="0.5" value={form.durationMonths} onChange={(e) => set('durationMonths', e.target.value)} className={inputCls} />
            </Field>
          </div>
        )}

        {!feeOnly && (
          <Field label="Batch (optional)" hint={batchMsg}>
            <select value={form.batchId || ''} onChange={(e) => set('batchId', e.target.value)} className={inputCls} disabled={!student || !batches.length}>
              <option value="">— Assign later —</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id} disabled={b.studentCount >= b.capacity && b.id !== existing?.batchId}>
                  {b.code} · {b.name} ({b.courseName}) · {b.days.join(', ')} {b.startTime}–{b.endTime} · {b.studentCount}/{b.capacity}{b.studentCount >= b.capacity ? ' FULL' : ''}
                </option>
              ))}
            </select>
          </Field>
        )}

        <div className={`${card} p-4 space-y-3`}>
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5"><IndianRupee className="w-3.5 h-3.5" /> Fee plan</h4>
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
              <input type="checkbox" checked={form.isFree} onChange={(e) => set('isFree', e.target.checked)} />
              Free / scholarship course
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Total fee (₹)">
              <input inputMode="numeric" value={form.feeTotal} onChange={(e) => set('feeTotal', e.target.value)} className={inputCls} placeholder="0" />
            </Field>
            <Field label="Discount (₹)" hint={discountTooBig ? 'Discount is more than the fee' : ''}>
              <input inputMode="numeric" value={form.discount} onChange={(e) => set('discount', e.target.value)} className={inputCls} placeholder="0" disabled={form.isFree} />
            </Field>
            <div>
              <span className="text-[11px] font-bold text-slate-500">Final fee</span>
              <div className="mt-1 px-3 py-2 rounded-xl bg-slate-50 text-sm font-black text-slate-900">{rupees(feeFinal)}</div>
            </div>
          </div>
          {form.isFree ? (
            <Field label="Scholarship / free course note">
              <input value={form.scholarshipNote} onChange={(e) => set('scholarshipNote', e.target.value)} className={inputCls} placeholder="e.g. Govt scheme, merit scholarship" />
            </Field>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-500">Installments</span>
                <div className="flex flex-wrap gap-1.5">
                  {[1, 2, 3, 4].map((n) => (
                    <button type="button" key={n} onClick={() => splitEqually(n)} disabled={!feeFinal} className="px-2 py-1 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer">
                      {n === 1 ? 'Full' : `${n} equal`}
                    </button>
                  ))}
                  <button type="button" onClick={() => setRows((r) => [...r, { dueDate: todayKey(), amount: '' }])} className="flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 text-[11px] font-bold text-blue-700 hover:bg-blue-100 cursor-pointer">
                    <Plus className="w-3 h-3" /> Add row
                  </button>
                </div>
              </div>
              {rows.length === 0 ? (
                <p className="text-[11px] font-semibold text-slate-400">No installment added: the full final fee ({rupees(feeFinal)}) will be due today.</p>
              ) : rows.map((r, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="w-6 text-[11px] font-black text-slate-400">#{i + 1}</span>
                  <input type="date" value={r.dueDate} onChange={(e) => setRows((list) => list.map((x, k) => (k === i ? { ...x, dueDate: e.target.value } : x)))} className={`${inputCls} mt-0 flex-1`} />
                  <input inputMode="numeric" value={r.amount} placeholder="Amount ₹" onChange={(e) => setRows((list) => list.map((x, k) => (k === i ? { ...x, amount: e.target.value } : x)))} className={`${inputCls} mt-0 flex-1`} />
                  <button type="button" onClick={() => setRows((list) => list.filter((_, k) => k !== i))} className="p-2 rounded-lg hover:bg-rose-50 text-rose-500 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))}
              {rows.length > 0 && (
                <div className={`text-xs font-bold ${mismatch ? 'text-rose-600' : 'text-emerald-600'}`}>
                  Installments total {rupees(rowsTotal)} {mismatch ? `≠ final fee ${rupees(feeFinal)} (difference ${rupees(Math.abs(feeFinal - rowsTotal))})` : '= final fee ✓'}
                </div>
              )}
            </div>
          )}
        </div>

        {!feeOnly && (
          <Field label="Counselling notes">
            <textarea rows={3} value={form.notes} onChange={(e) => set('notes', e.target.value)} className={inputCls} placeholder="Background, preferred timing, documents pending…" />
          </Field>
        )}

        <Notice msg={msg} />
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button type="submit" className={btnPrimary} disabled={saving || mismatch || discountTooBig}>
            <Save className="w-3.5 h-3.5" /> {saving ? 'Saving…' : feeOnly ? 'Save fee plan' : existing ? 'Save changes' : 'Send for approval'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// DETAIL DRAWER
// ---------------------------------------------------------------------------
function AdmissionDrawer({ id, onClose, onChanged }) {
  const { can, user } = useAuth();
  const [a, setA] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState(false);
  const [adjustingFee, setAdjustingFee] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try { setA(await admissionModel.get(id)); } catch (e) { setError(e.message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn, okText) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fn();
      setMsg({ type: 'ok', text: res.message || okText });
      setRejecting(false);
      setReason('');
      await load();
      onChanged();
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const canEdit = can('admissions', 'edit');
  const isMine = a && user?.name && a.counsellorName === user.name && !user?.access?.isOwner;

  return createPortal(
    <div className="fixed inset-0 z-[9998] flex justify-end bg-slate-900/40" onClick={onClose}>
      <div className="w-full max-w-lg h-full bg-white dark:bg-slate-900 shadow-2xl overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-white dark:bg-slate-900 border-b border-slate-100 px-6 py-4 flex items-center justify-between">
          <div>
            <div className="font-mono font-black text-sm text-blue-700">{a?.admissionNo || '…'}</div>
            <div className="text-lg font-black text-slate-900 dark:text-white">{a?.studentName || (error ? 'Error' : 'Loading…')}</div>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"><X className="w-4 h-4" /></button>
        </div>

        {error && <div className="m-6"><Notice msg={{ type: 'error', text: error }} /></div>}
        {!a && !error && <div className="p-6 text-xs font-semibold text-slate-400">Loading admission…</div>}

        {a && (
          <div className="p-6 space-y-5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-2 py-1 rounded-lg font-bold ${STATUS_STYLES[a.status]}`}>{STATUS_LABELS[a.status] || a.status}</span>
              <span className="text-slate-500 font-semibold">Branch {a.branchCode} · created {fmtDate(a.createdAt)}</span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Info label="Student ID" value={a.studentId || '—'} mono />
              <Info label="Mobile" value={`+91 ${a.phone}`} />
              <Info label="Course" value={a.courseName} />
              <Info label="Duration" value={a.durationMonths ? `${a.durationMonths} months` : '—'} />
              <Info label="Batch" value={a.batch ? `${a.batch.code} · ${a.batch.name}` : 'Assign later'} />
              <Info label="Timing" value={a.batch ? `${(a.batch.days || []).join(', ')} ${a.batch.startTime}–${a.batch.endTime}` : '—'} />
              <Info label="Teacher" value={a.batch?.teacherName || '—'} />
              <Info label="Lead" value={a.leadId || '—'} mono />
              <Info label="Counsellor" value={a.counsellorName || '—'} />
              <Info label="Student status" value={a.student?.status || '—'} />
            </div>

            <div className={`${card} p-4 space-y-2`}>
              <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500">Fee plan</h4>
              {a.isFree ? (
                <div className="font-bold text-emerald-700">Free / scholarship{a.scholarshipNote ? ` — ${a.scholarshipNote}` : ''} (fee {rupees(a.feeTotal)})</div>
              ) : (
                <>
                  <div className="flex gap-4 font-semibold text-slate-600">
                    <span>Total {rupees(a.feeTotal)}</span><span>Discount {rupees(a.discount)}</span>
                    <span className="font-black text-slate-900">Final {rupees(a.feeFinal)}</span>
                  </div>
                  {(a.installments || []).map((i) => (
                    <div key={i.no} className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-50">
                      <span className="flex items-center gap-1.5 font-semibold text-slate-600"><CalendarDays className="w-3 h-3" /> #{i.no} · {fmtDate(i.dueDate)}</span>
                      <span className="font-black text-slate-900">{rupees(i.amount)}</span>
                    </div>
                  ))}
                </>
              )}
            </div>

            {a.notes && <div><div className="text-[11px] font-bold text-slate-500">Notes</div><p className="mt-1 whitespace-pre-wrap text-slate-700">{a.notes}</p></div>}
            {a.status === 'approved' && (
              <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 font-semibold">
                Approved by {a.approvedByName} on {fmtDate(a.approvedAt)} · Enrollment {a.enrollmentId || '—'}
              </div>
            )}
            {a.rejectReason && <div className="p-3 rounded-xl bg-rose-50 text-rose-800 font-semibold">Reason: {a.rejectReason}</div>}

            <Notice msg={msg} />

            {canEdit && a.status === 'pending' && (
              <div className="space-y-3 pt-2 border-t border-slate-100">
                {isMine && <p className="text-[11px] font-semibold text-amber-700">Aapne yeh counselling ki hai — approval koi doosra staff member karega.</p>}
                {!rejecting ? (
                  <div className="flex flex-wrap gap-2">
                    <button className={btnOk} disabled={busy || isMine} onClick={() => act(() => admissionModel.approve(a.id), 'Approved')}><Check className="w-3.5 h-3.5" /> Approve</button>
                    <button className={btnDanger} disabled={busy} onClick={() => setRejecting(true)}><Ban className="w-3.5 h-3.5" /> Reject</button>
                    <button className={btnGhost} disabled={busy} onClick={() => setEditing(true)}><Pencil className="w-3.5 h-3.5" /> Edit</button>
                    <button className={btnGhost} disabled={busy} onClick={() => window.confirm('Cancel this admission?') && act(() => admissionModel.cancel(a.id), 'Cancelled')}><XCircle className="w-3.5 h-3.5" /> Cancel</button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Field label="Reason for rejection">
                      <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className={inputCls} autoFocus />
                    </Field>
                    <div className="flex gap-2">
                      <button className={btnDanger} disabled={busy || reason.trim().length < 3} onClick={() => act(() => admissionModel.reject(a.id, reason.trim()), 'Rejected')}>Confirm reject</button>
                      <button className={btnGhost} onClick={() => setRejecting(false)}>Back</button>
                    </div>
                  </div>
                )}
              </div>
            )}
            {canEdit && a.status === 'approved' && (
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-start gap-2">
                <WelcomeButton admissionId={a.id} />
                <button className={btnGhost} disabled={busy} onClick={() => setAdjustingFee(true)}><IndianRupee className="w-3.5 h-3.5" /> Adjust fee plan</button>
                <button className={btnGhost} disabled={busy} onClick={() => {
                  const r = window.prompt('Cancel this approved admission? The student leaves the batch and the enrollment is cancelled. Reason:');
                  if (r !== null) act(() => admissionModel.cancel(a.id, r), 'Cancelled');
                }}><XCircle className="w-3.5 h-3.5" /> Cancel admission</button>
              </div>
            )}
          </div>
        )}
        {/* Inside the panel so clicks in the modal never reach the backdrop (React events bubble through portals) */}
        {editing && a && <AdmissionForm existing={a} onClose={() => setEditing(false)} onSaved={(t) => { setMsg({ type: 'ok', text: t }); load(); onChanged(); }} />}
        {adjustingFee && a && <AdmissionForm existing={a} feeOnly onClose={() => setAdjustingFee(false)} onSaved={(t) => { setMsg({ type: 'ok', text: t }); load(); onChanged(); }} />}
      </div>
    </div>,
    document.body
  );
}

function Info({ label, value, mono }) {
  return (
    <div>
      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</div>
      <div className={`font-bold text-slate-800 dark:text-slate-100 ${mono ? 'font-mono' : ''}`}>{value}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// MAIN VIEW
// ---------------------------------------------------------------------------
export const ADMISSION_PREFILL_KEY = 'cg_admission_prefill';

export function AdmissionsView() {
  const { can, user } = useAuth();
  const me = user?.access || {};
  const allBranches = me.isOwner || me.branchScope === 'all';
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [counts, setCounts] = useState({});
  const [status, setStatus] = useState('pending');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [branch, setBranch] = useState('');
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);
  const [creating, setCreating] = useState(false);
  const [prefill, setPrefill] = useState(null);
  const [openId, setOpenId] = useState(null);

  // "Admission" button on a lead: student + course + lead ID come ready
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(ADMISSION_PREFILL_KEY);
      if (!raw) return;
      sessionStorage.removeItem(ADMISSION_PREFILL_KEY);
      const p = JSON.parse(raw);
      if (p?.student?.id) { setPrefill(p); setCreating(true); }
    } catch { /* ignore */ }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await admissionModel.list({ status, q: query, branch, page });
      setRows(res.data || []);
      setTotal(res.total || 0);
      setPages(res.pages || 1);
      setCounts(res.statusCounts || {});
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [status, query, branch, page]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => realtimeAdminService.subscribe('admissions_updated', () => load()), [load]);
  useEffect(() => {
    const t = setTimeout(() => { setPage(1); setQuery(search.trim()); }, 350);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => { if (allBranches) batchModel.branches().then(setBranches).catch(() => setBranches([])); }, [allBranches]);

  const allCount = useMemo(() => Object.values(counts).reduce((a, b) => a + b, 0), [counts]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2"><UserCheck className="w-5 h-5 text-blue-600" /> Counselling &amp; Admission</h1>
          <p className="text-xs font-semibold text-slate-500">Counsellor form → approval by another staff member → student admitted, added to the batch and shown on the website.</p>
        </div>
        <div className="flex gap-2">
          <button className={btnGhost} onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
          {can('admissions', 'add') && <button className={btnPrimary} onClick={() => setCreating(true)}><Plus className="w-3.5 h-3.5" /> New admission</button>}
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-2xl border border-slate-200/80 shadow-2xs overflow-x-auto">
          {[['', `All (${allCount})`], ...Object.entries(STATUS_LABELS).map(([k, v]) => [k, `${v} (${counts[k] || 0})`])].map(([key, label]) => (
            <button key={key || 'all'} onClick={() => { setStatus(key); setPage(1); }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${status === key ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
              {label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          {allBranches && (
            <select value={branch} onChange={(e) => { setBranch(e.target.value); setPage(1); }} className="px-3 py-2 rounded-2xl bg-white border border-slate-200 text-xs font-bold">
              <option value="">All branches</option>
              {branches.filter((b) => b.code).map((b) => <option key={b.code} value={b.code}>{b.code} · {b.title}</option>)}
            </select>
          )}
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Admission no, student, mobile, course…"
              className="w-full pl-10 pr-4 py-2 rounded-2xl bg-white border border-slate-200 text-xs font-medium focus:outline-none focus:border-blue-500 shadow-2xs" />
          </div>
        </div>
      </div>

      {error && <Notice msg={{ type: 'error', text: error }} />}
      <Notice msg={notice} />

      <div className={`${card} overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200/80 text-[11px] font-black uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Admission</th>
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Course</th>
                <th className="px-4 py-3">Batch</th>
                <th className="px-4 py-3">Fee</th>
                <th className="px-4 py-3">Counsellor</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading && rows.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-400 font-semibold">Loading admissions…</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-400 font-semibold">
                  <GraduationCap className="w-6 h-6 mx-auto mb-2 text-slate-300" />
                  No admissions {status ? `with status "${STATUS_LABELS[status]}"` : 'yet'}.
                </td></tr>
              ) : rows.map((a) => (
                <tr key={a.id} onClick={() => setOpenId(a.id)} className="hover:bg-blue-50/40 cursor-pointer">
                  <td className="px-4 py-3 font-mono font-bold text-blue-700 whitespace-nowrap">{a.admissionNo}{allBranches && <span className="ml-1 text-slate-400">{a.branchCode}</span>}</td>
                  <td className="px-4 py-3"><div className="font-bold text-slate-900 dark:text-white">{a.studentName}</div><div className="font-mono text-[11px] text-slate-500">{a.studentId}</div></td>
                  <td className="px-4 py-3 font-semibold text-slate-700">{a.courseName}</td>
                  <td className="px-4 py-3 font-mono text-slate-600 whitespace-nowrap">{a.batchCode || '—'}</td>
                  <td className="px-4 py-3 font-bold whitespace-nowrap">{a.isFree ? <span className="text-emerald-600">Free</span> : rupees(a.feeFinal)}</td>
                  <td className="px-4 py-3 text-slate-600">{a.counsellorName || '—'}</td>
                  <td className="px-4 py-3"><span className={`px-2 py-1 rounded-lg font-bold ${STATUS_STYLES[a.status]}`}>{STATUS_LABELS[a.status] || a.status}</span></td>
                  <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{fmtDate(a.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 text-xs font-semibold text-slate-500">
          <span>{total} admission{total === 1 ? '' : 's'}</span>
          <div className="flex items-center gap-2">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer">Prev</button>
            <span>Page {page} / {pages}</span>
            <button disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer">Next</button>
          </div>
        </div>
      </div>

      {creating && <AdmissionForm prefill={prefill} onClose={() => { setCreating(false); setPrefill(null); }} onSaved={(t) => { setNotice({ type: 'ok', text: t }); setStatus('pending'); load(); }} />}
      {openId && <AdmissionDrawer id={openId} onClose={() => setOpenId(null)} onChanged={load} />}
    </div>
  );
}
