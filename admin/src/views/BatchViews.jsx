/**
 * ============================================================================
 * VIEW: BATCHES & DAILY TOPICS (BatchViews.jsx)
 * ============================================================================
 * Batch cards by status, "New batch" form, and a batch drawer with
 * Students (add / remove, same branch only) and daily Topics.
 * The backend enforces every rule; buttons are only hidden here.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus, X, RefreshCw, Search, Save, Trash2, Users, BookOpen, Clock, CalendarDays, UserRound, Layers, Pencil, UserPlus, UserMinus
} from 'lucide-react';
import { batchModel } from '../models/batchModel';
import CoursePicker from '../components/CoursePicker';
import { apiFetch } from '../models/apiClient';
import { useAuth } from '../context/AuthContext';
import { realtimeAdminService } from '../services/realtimeAdminService';

const STATUS_LABELS = { upcoming: 'Upcoming', running: 'Running', completed: 'Completed', cancelled: 'Cancelled' };
const STATUS_STYLES = {
  upcoming: 'bg-blue-50 text-blue-700',
  running: 'bg-emerald-50 text-emerald-700',
  completed: 'bg-violet-50 text-violet-700',
  cancelled: 'bg-slate-100 text-slate-600'
};
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const fmtKey = (k) => (k ? new Date(`${k}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }) : '');
const toKey = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
const todayKey = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

const inputCls = 'mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:border-blue-500';
const btnPrimary = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer';
const btnGhost = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer disabled:opacity-50';
const btnDanger = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-bold cursor-pointer disabled:opacity-50';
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

function Modal({ title, onClose, children, wide }) {
  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" onMouseDown={onClose}>
      <div className={`${card} w-full ${wide ? 'max-w-2xl' : 'max-w-lg'} max-h-[90vh] overflow-y-auto p-5`} onMouseDown={(e) => e.stopPropagation()}>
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

// ---------------------------------------------------------------------------
// BATCH FORM (create + edit)
// ---------------------------------------------------------------------------
function BatchForm({ batch, onClose, onSaved }) {
  const { user } = useAuth();
  const me = user?.access || {};
  const allBranches = me.isOwner || me.branchScope === 'all';
  const editing = Boolean(batch?.id);
  const [form, setForm] = useState(() => ({
    name: batch?.name || '',
    courseName: batch?.courseName || '',
    courseCode: '',
    branchCode: batch?.branchCode || (allBranches ? '' : me.branchCode || ''),
    teacherId: batch?.teacherId || '',
    days: batch?.days || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    startTime: batch?.startTime || '10:00',
    endTime: batch?.endTime || '12:00',
    startDate: toKey(batch?.startDate),
    endDate: toKey(batch?.endDate),
    capacity: batch?.capacity ?? 30,
    status: batch?.status || 'upcoming'
  }));
  const [branches, setBranches] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [teacherMsg, setTeacherMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    if (allBranches && !editing) {
      batchModel.branches().then((list) => {
        const coded = list.filter((b) => b.code);
        setBranches(coded);
        setForm((f) => (f.branchCode ? f : { ...f, branchCode: coded[coded.length - 1]?.code || '' }));
      }).catch(() => setBranches([]));
    }
  }, [allBranches, editing]);

  useEffect(() => {
    if (!form.branchCode) return undefined;
    let alive = true;
    setTeacherMsg('Loading staff…');
    batchModel.teachers(form.branchCode)
      .then((list) => { if (alive) { setTeachers(list); setTeacherMsg(list.length ? '' : 'No active staff in this branch.'); } })
      .catch((e) => alive && setTeacherMsg(e.message));
    return () => { alive = false; };
  }, [form.branchCode]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const toggleDay = (d) => set('days', form.days.includes(d) ? form.days.filter((x) => x !== d) : DAYS.filter((x) => x === d || form.days.includes(x)));

  const submit = async (e) => {
    e.preventDefault();
    setMsg(null);
    if (!form.days.length) return setMsg({ type: 'error', text: 'Pick at least one class day' });
    if (form.endTime <= form.startTime) return setMsg({ type: 'error', text: 'End time must be after start time' });
    setSaving(true);
    try {
      const payload = {
        name: form.name, courseName: form.courseName, teacherId: form.teacherId || null, days: form.days,
        startTime: form.startTime, endTime: form.endTime, startDate: form.startDate || null, endDate: form.endDate || null,
        capacity: Number(form.capacity), status: form.status
      };
      const res = editing ? await batchModel.update(batch.id, payload) : await batchModel.create({ ...payload, branchCode: form.branchCode, courseCode: form.courseCode });
      onSaved(res.message || 'Saved', res.data);
      onClose();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={editing ? `Edit ${batch.code}` : 'New batch'} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Batch name"><input value={form.name} onChange={(e) => set('name', e.target.value)} className={inputCls} placeholder="e.g. Full Stack Morning" required /></Field>
          <div className="block sm:col-span-2">
            <span className="text-[11px] font-bold text-slate-500">Course</span>
            <CoursePicker
              value={form.courseName}
              onChange={(title, course) => setForm((f) => ({ ...f, courseName: title, courseCode: course?.code || '' }))}
              inputCls={inputCls}
              required
            />
            {!editing && (
              <span className="block mt-1 text-[10px] font-semibold text-slate-400">
                Batch code: <span className="font-mono font-black text-slate-600">{form.branchCode || 'BRANCH'}-{form.courseCode || 'B'}-01</span> (number auto)
              </span>
            )}
          </div>
          {allBranches && !editing ? (
            <Field label="Branch">
              <select value={form.branchCode} onChange={(e) => { set('branchCode', e.target.value); set('teacherId', ''); }} className={inputCls} required>
                <option value="">— Select —</option>
                {branches.map((b) => <option key={b.code} value={b.code}>{b.code} · {b.title}</option>)}
              </select>
            </Field>
          ) : (
            <Field label="Branch"><div className="mt-1 px-3 py-2 rounded-xl bg-slate-50 text-xs font-bold text-slate-700">{form.branchCode || '—'}</div></Field>
          )}
          <Field label="Teacher" hint={teacherMsg}>
            <select value={form.teacherId || ''} onChange={(e) => set('teacherId', e.target.value)} className={inputCls}>
              <option value="">— Not assigned —</option>
              {teachers.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.roleName}{t.branchCode ? '' : ' (all branches)'}</option>)}
            </select>
          </Field>
        </div>

        <Field label="Class days">
          <div className="mt-1 flex flex-wrap gap-1.5">
            {DAYS.map((d) => (
              <button type="button" key={d} onClick={() => toggleDay(d)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${form.days.includes(d) ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>{d}</button>
            ))}
          </div>
        </Field>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Field label="Start time"><input type="time" value={form.startTime} onChange={(e) => set('startTime', e.target.value)} className={inputCls} required /></Field>
          <Field label="End time"><input type="time" value={form.endTime} onChange={(e) => set('endTime', e.target.value)} className={inputCls} required /></Field>
          <Field label="Start date"><input type="date" value={form.startDate} onChange={(e) => set('startDate', e.target.value)} className={inputCls} /></Field>
          <Field label="End date"><input type="date" value={form.endDate} onChange={(e) => set('endDate', e.target.value)} className={inputCls} /></Field>
          <Field label="Capacity"><input type="number" min="1" max="500" value={form.capacity} onChange={(e) => set('capacity', e.target.value)} className={inputCls} required /></Field>
          <Field label="Status">
            <select value={form.status} onChange={(e) => set('status', e.target.value)} className={inputCls}>
              {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
        </div>

        <Notice msg={msg} />
        <div className="flex justify-end gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button type="submit" className={btnPrimary} disabled={saving}><Save className="w-3.5 h-3.5" /> {saving ? 'Saving…' : editing ? 'Save changes' : 'Create batch'}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// STUDENTS TAB
// ---------------------------------------------------------------------------
const searchStudentsFor = async (can, q, branch) => {
  if (can('admissions', 'view')) return admissionModel.searchStudents(q, branch);
  const p = new URLSearchParams({ limit: '20' });
  if (q) p.set('search', q);
  if (branch) p.set('branch', branch);
  const res = await apiFetch(`/admin/students?${p.toString()}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.message || `Request failed (${res.status})`);
  return (data.data || []).map((s) => ({ ...s, id: s.id }));
};

function StudentsTab({ batch, onChanged }) {
  const { can, user } = useAuth();
  // Teachers (own batches only) cannot add or remove students
  const canEdit = can('batches', 'edit') && !user?.access?.ownBatchesOnly;
  const canSearch = can('admissions', 'view') || can('students', 'view');
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const inBatch = useMemo(() => new Set((batch.students || []).map((s) => String(s.id))), [batch.students]);
  const full = (batch.students || []).length >= batch.capacity;

  useEffect(() => {
    if (!canEdit || !canSearch) return undefined;
    let alive = true;
    const t = setTimeout(async () => {
      setSearching(true);
      setSearchErr('');
      try {
        const list = await searchStudentsFor(can, q.trim(), batch.branchCode);
        if (alive) setResults(list.filter((s) => !s.branchCode || s.branchCode === batch.branchCode));
      } catch (e) {
        if (alive) setSearchErr(e.message);
      } finally {
        if (alive) setSearching(false);
      }
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [q, batch.branchCode, can, canEdit, canSearch]);

  const change = async (body, okText) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await batchModel.changeStudents(batch.id, body);
      setMsg({ type: 'ok', text: res.message || okText });
      onChanged();
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs font-bold text-slate-600">
        <span>{batch.students.length} / {batch.capacity} students</span>
        {full && <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700">Batch full</span>}
      </div>
      <Notice msg={msg} />
      {batch.students.length === 0 ? (
        <p className="text-xs font-semibold text-slate-400">No student in this batch yet.</p>
      ) : (
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-100">
          {batch.students.map((s) => (
            <div key={s.id} className="flex items-center justify-between px-3 py-2 text-xs">
              <div>
                <span className="font-bold text-slate-900 dark:text-white">{s.name}</span>
                <span className="ml-2 font-mono font-bold text-blue-700">{s.studentId || '—'}</span>
                <span className="ml-2 text-slate-500">+91 {s.phone} · {s.status}</span>
              </div>
              {canEdit && (
                <button disabled={busy} onClick={() => window.confirm(`Remove ${s.name} from ${batch.code}?`) && change({ remove: [s.id] }, 'Removed')}
                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer disabled:opacity-40" title="Remove"><UserMinus className="w-3.5 h-3.5" /></button>
              )}
            </div>
          ))}
        </div>
      )}

      {canEdit && (
        <div className="space-y-2 pt-3 border-t border-slate-100">
          <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500">Add student ({batch.branchCode} branch only)</h4>
          {!canSearch ? (
            <p className="text-xs font-semibold text-slate-400">You need Students or Admissions access to search students.</p>
          ) : (
            <>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, Student ID or mobile" className={`${inputCls} mt-0 pl-8`} />
              </div>
              <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-100 divide-y divide-slate-100">
                {searching && results.length === 0 ? (
                  <div className="px-3 py-3 text-[11px] font-semibold text-slate-400">Searching…</div>
                ) : searchErr ? (
                  <div className="px-3 py-3 text-[11px] font-bold text-rose-600">{searchErr}</div>
                ) : results.length === 0 ? (
                  <div className="px-3 py-3 text-[11px] font-semibold text-slate-400">No student of this branch found.</div>
                ) : results.map((s) => {
                  const already = inBatch.has(String(s.id));
                  return (
                    <div key={s.id} className="flex items-center justify-between px-3 py-2 text-xs">
                      <div>
                        <span className="font-bold text-slate-900 dark:text-white">{s.name}</span>
                        <span className="ml-2 font-mono font-bold text-blue-700">{s.studentId || '—'}</span>
                        <span className="ml-2 text-slate-500">+91 {s.phone} · {s.status}</span>
                      </div>
                      {already ? (
                        <span className="text-[11px] font-bold text-emerald-600">In batch</span>
                      ) : (
                        <button disabled={busy || full} onClick={() => change({ add: [s.id] }, 'Added')}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 text-blue-700 font-bold hover:bg-blue-100 cursor-pointer disabled:opacity-40"><UserPlus className="w-3 h-3" /> Add</button>
                      )}
                    </div>
                  );
                })}
              </div>
              <p className="text-[10px] font-semibold text-slate-400">Tip: Admission approve hone par student apne aap batch me jud jata hai.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// TOPICS TAB
// ---------------------------------------------------------------------------
function TopicsTab({ batch }) {
  const { can } = useAuth();
  const canEdit = can('batches', 'edit');
  const [topics, setTopics] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ date: todayKey(), title: '', details: '', homework: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setTopics(await batchModel.topics(batch.id)); } catch (e) { setError(e.message); } finally { setLoading(false); }
  }, [batch.id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => realtimeAdminService.subscribe('batch_topic_added', () => load()), [load]);

  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await batchModel.addTopic(batch.id, form);
      setForm({ date: todayKey(), title: '', details: '', homework: '' });
      setMsg({ type: 'ok', text: 'Topic added — students see it on their portal.' });
      load();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (t) => {
    if (!window.confirm(`Delete topic "${t.title}"?`)) return;
    setMsg(null);
    try { await batchModel.deleteTopic(t.id); load(); } catch (err) { setMsg({ type: 'error', text: err.message }); }
  };

  return (
    <div className="space-y-4">
      {canEdit && (
        <form onSubmit={add} className={`${card} p-4 space-y-2`}>
          <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-500">Today's topic / aaj kya padhaya</h4>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Date"><input type="date" value={form.date} max={todayKey()} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} required /></Field>
            <div className="col-span-2"><Field label="Title"><input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputCls} placeholder="e.g. Flexbox & Grid" required /></Field></div>
          </div>
          <Field label="Details (optional)"><textarea rows={2} value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} className={inputCls} placeholder="What was taught, links, notes…" /></Field>
          <Field label="Homework (optional)"><textarea rows={2} value={form.homework} onChange={(e) => setForm({ ...form, homework: e.target.value })} className={inputCls} placeholder="e.g. Make a counter app with useState" /></Field>
          <div className="flex justify-end"><button className={btnPrimary} disabled={busy || form.title.trim().length < 2}><Plus className="w-3.5 h-3.5" /> {busy ? 'Adding…' : 'Add topic'}</button></div>
        </form>
      )}
      <Notice msg={msg} />
      {error && <Notice msg={{ type: 'error', text: error }} />}
      {loading && topics.length === 0 ? (
        <p className="text-xs font-semibold text-slate-400">Loading topics…</p>
      ) : topics.length === 0 ? (
        <p className="text-xs font-semibold text-slate-400">No topic added yet.</p>
      ) : (
        <div className="space-y-2">
          {topics.map((t) => (
            <div key={t.id} className="p-3 rounded-xl border border-slate-100 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[10px] font-black uppercase tracking-wider text-blue-600">{fmtKey(t.date)}</div>
                  <div className="font-bold text-slate-900 dark:text-white">{t.title}</div>
                  {t.details && <p className="mt-1 whitespace-pre-wrap text-slate-600">{t.details}</p>}
                  {t.homework && <p className="mt-1.5 px-2 py-1 rounded-lg bg-amber-50 text-amber-800 whitespace-pre-wrap"><span className="font-black">Homework: </span>{t.homework}</p>}
                  <div className="mt-1 text-[10px] font-semibold text-slate-400">by {t.addedByName || '—'}</div>
                </div>
                {canEdit && <button onClick={() => remove(t)} className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer" title="Delete"><Trash2 className="w-3.5 h-3.5" /></button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// BATCH DRAWER
// ---------------------------------------------------------------------------
function BatchDrawer({ id, onClose, onChanged }) {
  const { can, user } = useAuth();
  const teacherOnly = Boolean(user?.access?.ownBatchesOnly);
  const [batch, setBatch] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('students');
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try { setBatch(await batchModel.get(id)); } catch (e) { setError(e.message); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const refresh = () => { load(); onChanged(); };
  const remove = async () => {
    if (!window.confirm(`Delete batch ${batch.code}? This also deletes its topics.`)) return;
    try { await batchModel.remove(batch.id); onChanged(); onClose(); } catch (e) { setMsg({ type: 'error', text: e.message }); }
  };

  return createPortal(
    <div className="fixed inset-0 z-[9998] flex justify-end bg-slate-900/40" onClick={onClose}>
      <div className="w-full max-w-xl h-full bg-white dark:bg-slate-900 shadow-2xl overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 bg-white dark:bg-slate-900 border-b border-slate-100 px-6 pt-4">
          <div className="flex items-start justify-between">
            <div>
              <div className="font-mono font-black text-sm text-blue-700">{batch?.code || '…'}</div>
              <div className="text-lg font-black text-slate-900 dark:text-white">{batch?.name || (error ? 'Error' : 'Loading…')}</div>
              {batch && (
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-semibold text-slate-500">
                  <span className="flex items-center gap-1"><BookOpen className="w-3 h-3" />{batch.courseName}</span>
                  <span className="flex items-center gap-1"><UserRound className="w-3 h-3" />{batch.teacherName || 'No teacher'}</span>
                  <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{batch.days.join(', ')} {batch.startTime}–{batch.endTime}</span>
                  <span className="flex items-center gap-1"><CalendarDays className="w-3 h-3" />{fmtDate(batch.startDate)} → {fmtDate(batch.endDate)}</span>
                </div>
              )}
            </div>
            <button onClick={onClose} className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
          {batch && (
            <div className="mt-3 flex items-center justify-between">
              <div className="flex gap-1">
                {[['students', `Students (${batch.students.length})`], ['topics', 'Topics']].map(([k, label]) => (
                  <button key={k} onClick={() => setTab(k)} className={`px-3 py-2 text-xs font-bold border-b-2 cursor-pointer ${tab === k ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{label}</button>
                ))}
              </div>
              <div className="flex gap-1.5 pb-1">
                {can('batches', 'edit') && !teacherOnly && <button className={`${btnGhost} px-2.5 py-1.5`} onClick={() => setEditing(true)}><Pencil className="w-3 h-3" /> Edit</button>}
                {can('batches', 'delete') && <button className={`${btnDanger} px-2.5 py-1.5`} onClick={remove} disabled={batch.students.length > 0 || batch.attendanceCount > 0} title={batch.students.length || batch.attendanceCount ? 'Only empty batches without attendance can be deleted' : 'Delete'}><Trash2 className="w-3 h-3" /></button>}
              </div>
            </div>
          )}
        </div>

        <div className="p-6 space-y-3">
          {error && <Notice msg={{ type: 'error', text: error }} />}
          <Notice msg={msg} />
          {!batch && !error && <p className="text-xs font-semibold text-slate-400">Loading batch…</p>}
          {batch && tab === 'students' && <StudentsTab batch={batch} onChanged={refresh} />}
          {batch && tab === 'topics' && <TopicsTab batch={batch} />}
        </div>
        {editing && batch && <BatchForm batch={batch} onClose={() => setEditing(false)} onSaved={(t) => { setMsg({ type: 'ok', text: t }); refresh(); }} />}
      </div>
    </div>,
    document.body
  );
}

// ---------------------------------------------------------------------------
// MAIN VIEW
// ---------------------------------------------------------------------------
export function BatchesView() {
  const { can, user } = useAuth();
  const me = user?.access || {};
  const allBranches = me.isOwner || me.branchScope === 'all';
  const [rows, setRows] = useState([]);
  const [counts, setCounts] = useState({});
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [branch, setBranch] = useState('');
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await batchModel.list({ status, q: query, branch, limit: 200 });
      setRows(res.data || []);
      setCounts(res.statusCounts || {});
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [status, query, branch]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => realtimeAdminService.subscribe('batches_updated', () => load()), [load]);
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => { if (allBranches) batchModel.branches().then((l) => setBranches(l.filter((b) => b.code))).catch(() => setBranches([])); }, [allBranches]);

  const allCount = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2"><Layers className="w-5 h-5 text-blue-600" /> {me.ownBatchesOnly ? 'My Batches' : 'Batches'}</h1>
          <p className="text-xs font-semibold text-slate-500">{me.ownBatchesOnly ? 'Only the batches where you are the teacher. Open a batch to see students and add the daily topic + homework.' : 'Course batches with teacher, timing and students. Teachers add the daily topic here; students see it on their portal.'}</p>
        </div>
        <div className="flex gap-2">
          <button className={btnGhost} onClick={load}><RefreshCw className="w-3.5 h-3.5" /> Refresh</button>
          {can('batches', 'add') && <button className={btnPrimary} onClick={() => setCreating(true)}><Plus className="w-3.5 h-3.5" /> New batch</button>}
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-2xl border border-slate-200/80 shadow-2xs overflow-x-auto">
          {[['', `All (${allCount})`], ...Object.entries(STATUS_LABELS).map(([k, v]) => [k, `${v} (${counts[k] || 0})`])].map(([key, label]) => (
            <button key={key || 'all'} onClick={() => setStatus(key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${status === key ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{label}</button>
          ))}
        </div>
        <div className="flex gap-2">
          {allBranches && (
            <select value={branch} onChange={(e) => setBranch(e.target.value)} className="px-3 py-2 rounded-2xl bg-white border border-slate-200 text-xs font-bold">
              <option value="">All branches</option>
              {branches.map((b) => <option key={b.code} value={b.code}>{b.code} · {b.title}</option>)}
            </select>
          )}
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Batch, code, course or teacher…"
              className="w-full pl-10 pr-4 py-2 rounded-2xl bg-white border border-slate-200 text-xs font-medium focus:outline-none focus:border-blue-500 shadow-2xs" />
          </div>
        </div>
      </div>

      {error && <Notice msg={{ type: 'error', text: error }} />}
      <Notice msg={notice} />

      {loading && rows.length === 0 ? (
        <div className={`${card} p-10 text-center text-xs font-semibold text-slate-400`}>Loading batches…</div>
      ) : rows.length === 0 ? (
        <div className={`${card} p-10 text-center text-xs font-semibold text-slate-400`}>
          <Layers className="w-6 h-6 mx-auto mb-2 text-slate-300" />
          No batches {status ? `with status "${STATUS_LABELS[status]}"` : 'yet'}.{can('batches', 'add') && !status ? ' Create the first one with "New batch".' : ''}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {rows.map((b) => {
            const pct = Math.min(100, Math.round((b.studentCount / Math.max(1, b.capacity)) * 100));
            return (
              <button key={b.id} onClick={() => setOpenId(b.id)} className={`${card} p-4 text-left hover:border-blue-300 hover:shadow-md transition-all cursor-pointer`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-[11px] font-black text-blue-700">{b.code}</div>
                    <div className="text-sm font-black text-slate-900 dark:text-white">{b.name}</div>
                    <div className="text-[11px] font-semibold text-slate-500">{b.courseName}</div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-lg text-[11px] font-bold ${STATUS_STYLES[b.status]}`}>{STATUS_LABELS[b.status]}</span>
                </div>
                <div className="mt-3 space-y-1 text-[11px] font-semibold text-slate-600">
                  <div className="flex items-center gap-1.5"><UserRound className="w-3 h-3 text-slate-400" />{b.teacherName || 'No teacher assigned'}</div>
                  <div className="flex items-center gap-1.5"><Clock className="w-3 h-3 text-slate-400" />{b.days.join(', ')} · {b.startTime}–{b.endTime}</div>
                  <div className="flex items-center gap-1.5"><CalendarDays className="w-3 h-3 text-slate-400" />{fmtDate(b.startDate)} → {fmtDate(b.endDate)}</div>
                </div>
                <div className="mt-3">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                    <span className="flex items-center gap-1"><Users className="w-3 h-3" />{b.studentCount} / {b.capacity}</span>
                    {allBranches && <span>{b.branchCode}</span>}
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div className={`h-full ${pct >= 100 ? 'bg-amber-500' : 'bg-blue-500'}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {creating && <BatchForm onClose={() => setCreating(false)} onSaved={(t) => { setNotice({ type: 'ok', text: t }); load(); }} />}
      {openId && <BatchDrawer id={openId} onClose={() => setOpenId(null)} onChanged={load} />}
    </div>
  );
}
