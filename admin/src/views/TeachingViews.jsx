/**
 * ============================================================================
 * VIEW: TESTS & MARKS, STUDENT PROGRESS (TeachingViews.jsx)
 * ============================================================================
 * AssessmentsView    → create test / assignment, enter marks per student, publish to students
 * StudentProgressView→ teacher's progress notes, concerns and "course complete" (certificate) requests
 * Teachers see only their own batches (the server decides; this screen only shows what it gets).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus, X, RefreshCw, Save, Trash2, FileText, BarChart3, Star, CheckCircle2, XCircle, Award, Eye, EyeOff
} from 'lucide-react';
import { batchModel } from '../models/batchModel';
import { teachingModel } from '../models/teachingModel';
import { useAuth } from '../context/AuthContext';
import { realtimeAdminService } from '../services/realtimeAdminService';

const inputCls = 'mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:border-blue-500';
const btnPrimary = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer';
const btnGhost = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer disabled:opacity-50';
const btnDanger = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-bold cursor-pointer disabled:opacity-50';
const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs';

const todayKey = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const fmtKey = (k) => (k ? new Date(`${k}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const fmtTime = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

const KIND_LABELS = { test: 'Test', assignment: 'Assignment', quiz: 'Quiz', project: 'Project' };
const NOTE_LABELS = { progress: 'Progress', concern: 'Concern', completed: 'Course complete' };
const NOTE_STYLES = {
  progress: 'bg-blue-50 text-blue-700',
  concern: 'bg-amber-50 text-amber-700',
  completed: 'bg-emerald-50 text-emerald-700'
};
const STATUS_STYLES = { open: 'bg-amber-50 text-amber-700', done: 'bg-emerald-50 text-emerald-700', rejected: 'bg-rose-50 text-rose-700' };
const STATUS_LABELS = { open: 'Waiting for admin', done: 'Certificate done', rejected: 'Rejected' };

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

/** Batches the user may see (teachers: only their own; the server filters) */
function useBatches() {
  const [batches, setBatches] = useState([]);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const r = await batchModel.list({ limit: 100 });
      setBatches((r.data || []).filter((b) => b.status !== 'cancelled'));
    } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => realtimeAdminService.subscribe('batches_updated', () => load()), [load]);
  return { batches, error };
}

function BatchSelect({ batches, value, onChange, allLabel = 'All my batches', required }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={inputCls} required={required}>
      {!required && <option value="">{allLabel}</option>}
      {required && <option value="">Pick a batch…</option>}
      {batches.map((b) => <option key={b.id} value={b.id}>{b.code} — {b.name} ({b.studentCount})</option>)}
    </select>
  );
}

function Stars({ value, onChange }) {
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <button type="button" key={n} disabled={!onChange} onClick={() => onChange?.(value === n ? null : n)}
          className={`p-0.5 ${onChange ? 'cursor-pointer' : 'cursor-default'}`} title={`${n} / 5`}>
          <Star className={`w-3.5 h-3.5 ${value >= n ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
        </button>
      ))}
    </div>
  );
}

// ===========================================================================
// TESTS & MARKS
// ===========================================================================

function NewTestForm({ batches, defaultBatch, onClose, onCreated }) {
  const [form, setForm] = useState({ batchId: defaultBatch || '', title: '', kind: 'test', date: todayKey(), maxMarks: 20, description: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const r = await teachingModel.createAssessment(form);
      onCreated(r.data);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="New test / assignment" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Batch"><BatchSelect batches={batches} value={form.batchId} onChange={(v) => setForm({ ...form, batchId: v })} required /></Field>
        <Field label="Name"><input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputCls} placeholder="e.g. React Hooks quiz" required /></Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Type">
            <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className={inputCls}>
              {Object.entries(KIND_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Date"><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} required /></Field>
          <Field label="Maximum marks"><input type="number" min={1} max={1000} value={form.maxMarks} onChange={(e) => setForm({ ...form, maxMarks: e.target.value })} className={inputCls} required /></Field>
        </div>
        <Field label="Details (optional)"><textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} placeholder="Syllabus, questions, submission link…" /></Field>
        <Notice msg={msg} />
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button className={btnPrimary} disabled={busy || !form.batchId || form.title.trim().length < 2}><Plus className="w-3.5 h-3.5" /> {busy ? 'Creating…' : 'Create & enter marks'}</button>
        </div>
      </form>
    </Modal>
  );
}

function MarksEditor({ id, onClose, onChanged }) {
  const { can } = useAuth();
  const canEdit = can('batches', 'edit');
  const [test, setTest] = useState(null);
  const [rows, setRows] = useState([]);
  const [published, setPublished] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const t = await teachingModel.assessment(id);
      setTest(t);
      setPublished(t.published);
      setRows(t.marks.map((m) => ({ ...m, score: m.score === null ? '' : String(m.score) })));
    } catch (e) { setError(e.message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const setRow = (i, patch) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = async (publishNow = published) => {
    setBusy(true);
    setMsg(null);
    try {
      await teachingModel.saveAssessment(id, {
        published: publishNow,
        marks: rows.map((r) => ({ studentRef: r.studentRef, score: r.absent || r.score === '' ? null : Number(r.score), absent: r.absent, remark: r.remark }))
      });
      setPublished(publishNow);
      setMsg({ type: 'ok', text: publishNow ? 'Marks saved — students can see their marks now.' : 'Marks saved (not shown to students yet).' });
      onChanged();
      load();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete "${test.title}" and all its marks?`)) return;
    try { await teachingModel.removeAssessment(id); onChanged(); onClose(); } catch (err) { setMsg({ type: 'error', text: err.message }); }
  };

  const max = test?.maxMarks || 0;
  return (
    <Modal title={test ? `${test.title} · ${test.batchCode}` : 'Marks'} onClose={onClose} wide>
      {error && <Notice msg={{ type: 'error', text: error }} />}
      {!test ? <p className="text-xs font-semibold text-slate-400">Loading…</p> : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-500">
            <span className="px-2 py-0.5 rounded-lg bg-slate-100">{KIND_LABELS[test.kind]}</span>
            <span>{fmtKey(test.date)}</span>
            <span>· Max {max}</span>
            {test.average !== null && <span>· Average {test.average}</span>}
            <span className={`px-2 py-0.5 rounded-lg ${published ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{published ? 'Shown to students' : 'Hidden from students'}</span>
          </div>
          {test.description && <p className="text-xs text-slate-600 whitespace-pre-wrap">{test.description}</p>}
          {rows.length === 0 ? <p className="text-xs font-semibold text-slate-400">No students in this batch yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-[10px] font-black uppercase tracking-wider text-slate-400 border-b border-slate-100">
                    <th className="py-2 pr-2">Student</th><th className="py-2 pr-2 w-28">Marks / {max}</th><th className="py-2 pr-2 w-20">Absent</th><th className="py-2">Remark</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => {
                    const bad = r.score !== '' && (Number(r.score) < 0 || Number(r.score) > max);
                    return (
                      <tr key={r.studentRef} className="border-b border-slate-50">
                        <td className="py-1.5 pr-2">
                          <div className="font-bold text-slate-900 dark:text-white">{r.name}</div>
                          <div className="text-[10px] text-slate-400">{r.studentId}{r.leftBatch ? ' · left batch' : ''}</div>
                        </td>
                        <td className="py-1.5 pr-2">
                          <input type="number" step="0.5" min={0} max={max} disabled={!canEdit || r.absent} value={r.absent ? '' : r.score}
                            onChange={(e) => setRow(i, { score: e.target.value })}
                            className={`${inputCls} mt-0 ${bad ? 'border-rose-400' : ''}`} placeholder="—" />
                        </td>
                        <td className="py-1.5 pr-2"><input type="checkbox" disabled={!canEdit} checked={r.absent} onChange={(e) => setRow(i, { absent: e.target.checked })} className="w-4 h-4 accent-blue-600" /></td>
                        <td className="py-1.5"><input disabled={!canEdit} value={r.remark} onChange={(e) => setRow(i, { remark: e.target.value })} className={`${inputCls} mt-0`} placeholder="Optional" maxLength={300} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <Notice msg={msg} />
          {canEdit && (
            <div className="flex flex-wrap justify-between gap-2">
              <div>{test.canDelete && <button className={btnDanger} onClick={remove}><Trash2 className="w-3.5 h-3.5" /> Delete</button>}</div>
              <div className="flex gap-2">
                <button className={btnGhost} disabled={busy} onClick={() => save(!published)}>
                  {published ? <><EyeOff className="w-3.5 h-3.5" /> Hide from students</> : <><Eye className="w-3.5 h-3.5" /> Save & show to students</>}
                </button>
                <button className={btnPrimary} disabled={busy} onClick={() => save(published)}><Save className="w-3.5 h-3.5" /> {busy ? 'Saving…' : 'Save marks'}</button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

export function AssessmentsView() {
  const { can, user } = useAuth();
  const teacherOnly = Boolean(user?.access?.ownBatchesOnly);
  const { batches } = useBatches();
  const [batchId, setBatchId] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setRows((await teachingModel.assessments({ batchId })).data || []); } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, [batchId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => realtimeAdminService.subscribe('assessments_updated', () => load()), [load]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2"><FileText className="w-5 h-5 text-blue-600" /> Tests & Marks</h1>
          <p className="text-xs font-semibold text-slate-500">{teacherOnly ? 'Tests and assignments for your batches. Students see their own marks after you press "show to students".' : 'Tests and assignments of every batch, with marks per student.'}</p>
        </div>
        <div className="flex gap-2">
          <button className={btnGhost} onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
          {can('batches', 'edit') && <button className={btnPrimary} onClick={() => setCreating(true)} disabled={!batches.length}><Plus className="w-3.5 h-3.5" /> New test</button>}
        </div>
      </div>
      <div className="max-w-sm"><BatchSelect batches={batches} value={batchId} onChange={setBatchId} allLabel={teacherOnly ? 'All my batches' : 'All batches'} /></div>
      {error && <Notice msg={{ type: 'error', text: error }} />}
      <div className={`${card} overflow-x-auto`}>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[10px] font-black uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800">
              <th className="px-4 py-3">Date</th><th className="px-4 py-3">Test</th><th className="px-4 py-3">Batch</th><th className="px-4 py-3">Max</th><th className="px-4 py-3">Marks entered</th><th className="px-4 py-3">Average</th><th className="px-4 py-3">Students</th><th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 ? (
              <tr><td colSpan={8} className="px-4 py-6 text-center text-slate-400 font-semibold">Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={8} className="px-4 py-6 text-center text-slate-400 font-semibold">No test yet.{can('batches', 'edit') ? ' Create one with "New test".' : ''}</td></tr>
            ) : rows.map((a) => (
              <tr key={a.id} className="border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                <td className="px-4 py-2.5 whitespace-nowrap font-semibold text-slate-500">{fmtKey(a.date)}</td>
                <td className="px-4 py-2.5"><div className="font-bold text-slate-900 dark:text-white">{a.title}</div><div className="text-[10px] text-slate-400">{KIND_LABELS[a.kind]} · by {a.createdByName || '—'}</div></td>
                <td className="px-4 py-2.5 font-semibold">{a.batchCode}</td>
                <td className="px-4 py-2.5 font-semibold">{a.maxMarks}</td>
                <td className="px-4 py-2.5 font-semibold">{a.entered}{a.absent ? ` · ${a.absent} absent` : ''}</td>
                <td className="px-4 py-2.5 font-semibold">{a.average ?? '—'}</td>
                <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${a.published ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{a.published ? 'Shown' : 'Hidden'}</span></td>
                <td className="px-4 py-2.5 text-right"><button className={`${btnGhost} px-3 py-1.5`} onClick={() => setOpenId(a.id)}>{can('batches', 'edit') ? 'Enter marks' : 'View'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {creating && <NewTestForm batches={batches} defaultBatch={batchId} onClose={() => setCreating(false)} onCreated={(t) => { setCreating(false); load(); setOpenId(t.id); }} />}
      {openId && <MarksEditor id={openId} onClose={() => setOpenId(null)} onChanged={load} />}
    </div>
  );
}

// ===========================================================================
// STUDENT PROGRESS
// ===========================================================================

function NoteForm({ batches, defaultBatch, onClose, onSaved }) {
  const [form, setForm] = useState({ batchId: defaultBatch || '', studentRef: '', kind: 'progress', rating: null, text: '' });
  const [students, setStudents] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    let live = true;
    setStudents([]);
    if (!form.batchId) return undefined;
    batchModel.get(form.batchId).then((b) => { if (live) setStudents(b.students || []); }).catch((e) => live && setMsg({ type: 'error', text: e.message }));
    return () => { live = false; };
  }, [form.batchId]);

  const submit = async (e) => {
    e.preventDefault();
    if (form.kind === 'completed' && !window.confirm('Send "course complete" to the admin for this student\'s certificate?')) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await teachingModel.addNote(form);
      onSaved(r.message);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Add student note" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Batch"><BatchSelect batches={batches} value={form.batchId} onChange={(v) => setForm({ ...form, batchId: v, studentRef: '' })} required /></Field>
          <Field label="Student">
            <select value={form.studentRef} onChange={(e) => setForm({ ...form, studentRef: e.target.value })} className={inputCls} required disabled={!form.batchId}>
              <option value="">{form.batchId ? 'Pick a student…' : 'Pick a batch first'}</option>
              {students.map((s) => <option key={s.id} value={s.id}>{s.name}{s.studentId ? ` (${s.studentId})` : ''}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Type">
          <div className="mt-1 flex flex-wrap gap-1.5">
            {Object.entries(NOTE_LABELS).map(([k, v]) => (
              <button type="button" key={k} onClick={() => setForm({ ...form, kind: k })}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${form.kind === k ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600'}`}>{v}</button>
            ))}
          </div>
        </Field>
        {form.kind === 'completed' && <p className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-3 py-2 rounded-xl">The admin gets this request and issues the certificate.</p>}
        {form.kind !== 'completed' && <Field label="Rating (optional)"><div className="mt-1"><Stars value={form.rating} onChange={(v) => setForm({ ...form, rating: v })} /></div></Field>}
        <Field label="Note"><textarea rows={3} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} className={inputCls} required
          placeholder={form.kind === 'completed' ? 'e.g. Finished all modules and the final project' : form.kind === 'concern' ? 'e.g. Missing classes, needs extra practice in JavaScript' : 'e.g. Good with React, weak in CSS layouts'} /></Field>
        <Notice msg={msg} />
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button className={btnPrimary} disabled={busy || !form.studentRef || form.text.trim().length < 3}><Save className="w-3.5 h-3.5" /> {busy ? 'Saving…' : form.kind === 'completed' ? 'Send to admin' : 'Save note'}</button>
        </div>
      </form>
    </Modal>
  );
}

export function StudentProgressView() {
  const { can, user } = useAuth();
  const teacherOnly = Boolean(user?.access?.ownBatchesOnly);
  const { batches } = useBatches();
  const [batchId, setBatchId] = useState('');
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('');
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ openCompleted: 0, canReview: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const r = await teachingModel.notes({ batchId, kind, status: kind === 'completed' ? status : '' });
      setRows(r.data || []);
      setMeta({ openCompleted: r.openCompleted || 0, canReview: Boolean(r.canReview) });
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, [batchId, kind, status]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => realtimeAdminService.subscribe('student_notes_updated', () => load()), [load]);

  const review = async (n, next) => {
    let reviewNote = '';
    if (next === 'rejected') {
      reviewNote = window.prompt('Why is it rejected? (the teacher will see this)') || '';
      if (reviewNote.trim().length < 3) return;
    }
    setMsg(null);
    try { const r = await teachingModel.reviewNote(n.id, { status: next, reviewNote }); setMsg({ type: 'ok', text: r.message }); load(); } catch (e) { setMsg({ type: 'error', text: e.message }); }
  };
  const remove = async (n) => {
    if (!window.confirm('Delete this note?')) return;
    setMsg(null);
    try { await teachingModel.removeNote(n.id); load(); } catch (e) { setMsg({ type: 'error', text: e.message }); }
  };

  const tabs = useMemo(() => [['', 'All'], ['progress', 'Progress'], ['concern', 'Concerns'], ['completed', 'Course complete']], []);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2"><BarChart3 className="w-5 h-5 text-blue-600" /> Student Progress</h1>
          <p className="text-xs font-semibold text-slate-500">{teacherOnly ? 'Write how your students are doing. When a student finishes the course, send "Course complete" — the admin issues the certificate.' : 'Teachers\' notes about students, and course-complete requests for certificates.'}</p>
        </div>
        <div className="flex gap-2">
          <button className={btnGhost} onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
          {can('batches', 'edit') && <button className={btnPrimary} onClick={() => setAdding(true)} disabled={!batches.length}><Plus className="w-3.5 h-3.5" /> Add note</button>}
        </div>
      </div>

      {meta.canReview && meta.openCompleted > 0 && (
        <button onClick={() => { setKind('completed'); setStatus('open'); }} className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-emerald-50 border border-emerald-100 text-emerald-800 text-xs font-bold text-left cursor-pointer">
          <Award className="w-4 h-4" /> {meta.openCompleted} course-complete request{meta.openCompleted > 1 ? 's' : ''} waiting for certificate — click to see
        </button>
      )}

      <div className="flex flex-col md:flex-row md:items-end gap-3">
        <div className="w-full md:max-w-xs"><BatchSelect batches={batches} value={batchId} onChange={setBatchId} allLabel={teacherOnly ? 'All my batches' : 'All batches'} /></div>
        <div className="flex flex-wrap gap-1.5">
          {tabs.map(([k, label]) => (
            <button key={k || 'all'} onClick={() => setKind(k)} className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${kind === k ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600 bg-white dark:bg-slate-900'}`}>{label}</button>
          ))}
        </div>
        {kind === 'completed' && (
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${inputCls} md:max-w-[180px]`}>
            <option value="">Any status</option>
            <option value="open">Waiting for admin</option>
            <option value="done">Certificate done</option>
            <option value="rejected">Rejected</option>
          </select>
        )}
      </div>

      <Notice msg={msg} />
      {error && <Notice msg={{ type: 'error', text: error }} />}

      {loading && rows.length === 0 ? (
        <p className="text-xs font-semibold text-slate-400">Loading…</p>
      ) : rows.length === 0 ? (
        <div className={`${card} p-8 text-center text-xs font-semibold text-slate-400`}>No notes yet.</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {rows.map((n) => (
            <div key={n.id} className={`${card} p-4 space-y-2`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-black text-slate-900 dark:text-white">{n.studentName}</div>
                  <div className="text-[10px] font-semibold text-slate-400">{n.studentId} · {n.batchCode} · {n.courseName}</div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${NOTE_STYLES[n.kind]}`}>{NOTE_LABELS[n.kind]}</span>
                  {n.kind === 'completed' && <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${STATUS_STYLES[n.status]}`}>{STATUS_LABELS[n.status]}</span>}
                </div>
              </div>
              {n.rating && <Stars value={n.rating} />}
              <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{n.text}</p>
              {n.reviewNote && <p className="text-[11px] px-2 py-1 rounded-lg bg-slate-50 text-slate-600"><span className="font-black">Admin: </span>{n.reviewNote}</p>}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[10px] font-semibold text-slate-400">by {n.addedByName || '—'} · {fmtTime(n.createdAt)}{n.reviewedByName ? ` · reviewed by ${n.reviewedByName}` : ''}</span>
                <div className="flex gap-1.5">
                  {meta.canReview && n.kind === 'completed' && n.status === 'open' && (
                    <>
                      <button className={`${btnGhost} px-2.5 py-1.5 text-emerald-700`} onClick={() => review(n, 'done')}><CheckCircle2 className="w-3.5 h-3.5" /> Certificate done</button>
                      <button className={`${btnGhost} px-2.5 py-1.5 text-rose-600`} onClick={() => review(n, 'rejected')}><XCircle className="w-3.5 h-3.5" /> Reject</button>
                    </>
                  )}
                  {n.canDelete && !(n.kind === 'completed' && n.status === 'done') && (
                    <button onClick={() => remove(n)} className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer" title="Delete"><Trash2 className="w-3.5 h-3.5" /></button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {adding && <NoteForm batches={batches} defaultBatch={batchId} onClose={() => setAdding(false)} onSaved={(m) => { setAdding(false); setMsg({ type: 'ok', text: m }); load(); }} />}
    </div>
  );
}

// ===========================================================================
// TEACHER HOME (dashboard for the Teacher role: own batches only, no fees / leads)
// ===========================================================================
const fmtDays = (d) => (d && d.length ? d.join(', ') : '—');

export function TeacherHomeView({ onOpen }) {
  const { user } = useAuth();
  const { batches, error } = useBatches();
  const running = batches.filter((b) => b.status === 'running' || b.status === 'upcoming');
  const students = batches.reduce((n, b) => n + (b.studentCount || 0), 0);
  const links = [
    ['academic-batches', 'My Batches', 'Students + today\'s topic & homework'],
    ['academic-attendance', 'Attendance', 'Mark today\'s class attendance'],
    ['academic-assessments', 'Tests & Marks', 'Create a test, enter marks'],
    ['academic-progress', 'Student Progress', 'Notes + course complete'],
    ['crm-communication', 'Student Chat', 'Reply to your students'],
    ['daily-reports', 'My Daily Report', 'Send today\'s work report']
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className={`${card} p-5`}>
        <h1 className="text-xl font-black text-slate-900 dark:text-white">Welcome back, <span className="text-blue-600">{user?.name || 'Teacher'}</span></h1>
        <p className="text-xs font-semibold text-slate-500 mt-1">{running.length} active batch{running.length === 1 ? '' : 'es'} · {students} student{students === 1 ? '' : 's'}</p>
      </div>
      {error && <Notice msg={{ type: 'error', text: error }} />}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        {links.map(([tab, label, sub]) => (
          <button key={tab} onClick={() => onOpen(tab)} className={`${card} p-4 text-left hover:border-blue-300 cursor-pointer`}>
            <div className="text-sm font-black text-slate-900 dark:text-white">{label}</div>
            <div className="text-[11px] font-semibold text-slate-500 mt-0.5">{sub}</div>
          </button>
        ))}
      </div>
      <div className={`${card} p-4`}>
        <h2 className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-2">My batches</h2>
        {batches.length === 0 ? <p className="text-xs font-semibold text-slate-400">No batch is assigned to you yet. The admin assigns batches.</p> : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {batches.map((b) => (
              <button key={b.id} onClick={() => onOpen('academic-batches')} className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                <div className="font-black text-slate-900 dark:text-white">{b.name}</div>
                <div className="text-[10px] font-semibold text-slate-400">{b.code} · {b.courseName}</div>
                <div className="mt-1 font-semibold text-slate-600">{fmtDays(b.days)} · {b.startTime}–{b.endTime} · {b.studentCount} students</div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
