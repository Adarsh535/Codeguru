/**
 * ============================================================================
 * VIEW: HR & PLACEMENT RECORDS (PlacementViews.jsx)
 * ============================================================================
 * Jobs, internships and industry visits per student (module: placements).
 * Summary cards, tabs per kind, table with status chips, add / edit modal and
 * the next 14 days of interviews. The backend enforces branch + permissions;
 * this screen only hides buttons the staff member cannot use.
 * (The website placement posters are a different screen: PlacementsManagerView.)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Briefcase, GraduationCap, Factory, Plus, X, Save, RefreshCw, Search, Pencil, Trash2,
  TrendingUp, Award, Building2, CalendarClock, Users
} from 'lucide-react';
import { placementModel } from '../models/placementModel';
import { useAuth } from '../context/AuthContext';

const TABS = [
  { key: 'job', label: 'Jobs', icon: Briefcase },
  { key: 'internship', label: 'Internships', icon: GraduationCap },
  { key: 'industry_visit', label: 'Industry visits', icon: Factory }
];
const STATUS_BY_KIND = {
  job: ['applied', 'interview', 'selected', 'joined', 'rejected'],
  internship: ['applied', 'interview', 'selected', 'joined', 'rejected'],
  industry_visit: ['planned', 'visited']
};
const STATUS_LABEL = {
  applied: 'Applied', interview: 'Interview', selected: 'Selected', joined: 'Joined',
  rejected: 'Rejected', planned: 'Planned', visited: 'Visited'
};
const STATUS_CHIP = {
  applied: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  interview: 'bg-amber-50 text-amber-700 border border-amber-100',
  selected: 'bg-blue-50 text-blue-700 border border-blue-100',
  joined: 'bg-emerald-50 text-emerald-700 border border-emerald-100',
  rejected: 'bg-rose-50 text-rose-700 border border-rose-100',
  planned: 'bg-violet-50 text-violet-700 border border-violet-100',
  visited: 'bg-emerald-50 text-emerald-700 border border-emerald-100'
};

const fmtDay = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const fmtDayTime = (d) => (d ? new Date(d).toLocaleString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const toInputDate = (d) => (d ? new Date(new Date(d).getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10) : '');
const lpa = (n) => (n ? `${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })} LPA` : '—');

const inputCls = 'mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:border-blue-500';
const btnPrimary = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer';
const btnGhost = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer';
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

function Modal({ title, onClose, children }) {
  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" onMouseDown={onClose}>
      <div className={`${card} w-full max-w-lg max-h-[90vh] overflow-y-auto p-5`} onMouseDown={(e) => e.stopPropagation()}>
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

function StatusChip({ status }) {
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wide ${STATUS_CHIP[status] || STATUS_CHIP.applied}`}>
      {STATUS_LABEL[status] || status}
    </span>
  );
}

function SummaryCard({ icon: Icon, label, value, tone }) {
  return (
    <div className={`${card} p-4 flex items-center gap-3`}>
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${tone}`}><Icon className="w-5 h-5" /></div>
      <div className="min-w-0">
        <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">{label}</div>
        <div className="text-lg font-black text-slate-900 dark:text-white truncate">{value}</div>
      </div>
    </div>
  );
}

/** Search-as-you-type student picker (branch-scoped on the server). */
function StudentPicker({ value, onChange }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  const [open, setOpen] = useState(false);
  const timer = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try { setRows(await placementModel.students(q)); } catch { setRows([]); }
    }, 250);
    return () => clearTimeout(timer.current);
  }, [q, open]);

  if (value) {
    return (
      <div className="mt-1 flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60">
        <div className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
          {value.name} <span className="text-slate-400 font-semibold">{value.studentId}</span>
        </div>
        <button type="button" onClick={() => { onChange(null); setOpen(true); }} className="text-[11px] font-bold text-blue-600 cursor-pointer">Change</button>
      </div>
    );
  }
  return (
    <div className="relative">
      <input
        className={inputCls}
        placeholder="Search name, Code Guru ID or phone"
        value={q}
        onFocus={() => setOpen(true)}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
      />
      {open && (
        <div className="absolute z-10 left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg">
          {rows.length === 0 && <div className="px-3 py-2 text-[11px] font-semibold text-slate-400">No students found</div>}
          {rows.map((s) => (
            <button
              type="button"
              key={s._id}
              onClick={() => { onChange(s); setOpen(false); setQ(''); }}
              className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <div className="text-xs font-bold text-slate-800 dark:text-slate-100">{s.name}</div>
              <div className="text-[10px] font-semibold text-slate-400">{s.studentId || 'No ID'} · {s.phone} · {s.branchCode || '—'}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function RecordForm({ record, defaultKind, onClose, onSaved }) {
  const editing = Boolean(record?._id);
  const [kind, setKind] = useState(record?.kind || defaultKind || 'job');
  const [student, setStudent] = useState(record?.studentRef ? { _id: record.studentRef, name: record.studentName, studentId: record.studentId } : null);
  const [batchId, setBatchId] = useState(record?.batchId || '');
  const [batches, setBatches] = useState([]);
  const [form, setForm] = useState({
    company: record?.company || '',
    role: record?.role || '',
    packageLpa: record?.packageLpa || '',
    status: record?.status || STATUS_BY_KIND[record?.kind || defaultKind || 'job'][0],
    eventDate: toInputDate(record?.eventDate),
    notes: record?.notes || ''
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const isVisit = kind === 'industry_visit';

  useEffect(() => {
    if (isVisit && batches.length === 0) placementModel.batches().then(setBatches).catch(() => {});
  }, [isVisit, batches.length]);

  const changeKind = (k) => {
    setKind(k);
    if (!STATUS_BY_KIND[k].includes(form.status)) setForm((f) => ({ ...f, status: STATUS_BY_KIND[k][0] }));
  };

  const save = async (e) => {
    e.preventDefault();
    setMsg(null);
    if (!isVisit && !student) return setMsg({ type: 'error', text: 'Choose the student.' });
    if (isVisit && !student && !batchId) return setMsg({ type: 'error', text: 'Choose a batch or a student.' });
    setSaving(true);
    try {
      const body = {
        kind,
        studentRef: student?._id || null,
        batchId: isVisit ? (batchId || null) : null,
        company: form.company,
        role: form.role,
        packageLpa: isVisit ? 0 : (form.packageLpa === '' ? 0 : Number(form.packageLpa)),
        status: form.status,
        eventDate: form.eventDate ? `${form.eventDate}T10:00:00+05:30` : null,
        notes: form.notes
      };
      if (editing) await placementModel.update(record._id, body);
      else await placementModel.create(body);
      onSaved(editing ? 'Record updated.' : 'Record added.');
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={editing ? 'Edit placement record' : 'Add placement record'} onClose={onClose}>
      <form onSubmit={save} className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {TABS.map((t) => (
            <button
              type="button"
              key={t.key}
              onClick={() => changeKind(t.key)}
              className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-xl text-[11px] font-bold border cursor-pointer ${kind === t.key ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}
            >
              <t.icon className="w-3.5 h-3.5" />{t.label}
            </button>
          ))}
        </div>

        {isVisit && (
          <Field label="Batch" hint="For a whole-batch visit choose the batch; or pick one student below.">
            <select className={inputCls} value={batchId || ''} onChange={(e) => setBatchId(e.target.value)}>
              <option value="">— No batch —</option>
              {batches.map((b) => <option key={b._id} value={b._id}>{b.code} · {b.name} ({b.studentCount})</option>)}
            </select>
          </Field>
        )}
        <Field label={isVisit ? 'Student (optional)' : 'Student'}>
          <StudentPicker value={student} onChange={setStudent} />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label={isVisit ? 'Company / place' : 'Company'}>
            <input className={inputCls} value={form.company} onChange={set('company')} required maxLength={120} />
          </Field>
          <Field label={isVisit ? 'Topic / department' : 'Role'}>
            <input className={inputCls} value={form.role} onChange={set('role')} maxLength={120} />
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          {!isVisit && (
            <Field label={kind === 'internship' ? 'Stipend (LPA)' : 'Package (LPA)'}>
              <input className={inputCls} type="number" min="0" step="0.01" value={form.packageLpa} onChange={set('packageLpa')} />
            </Field>
          )}
          <Field label="Status">
            <select className={inputCls} value={form.status} onChange={set('status')}>
              {STATUS_BY_KIND[kind].map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </Field>
          <Field label={isVisit ? 'Visit date' : 'Interview / joining date'}>
            <input className={inputCls} type="date" value={form.eventDate} onChange={set('eventDate')} />
          </Field>
        </div>
        <Field label="Notes">
          <textarea className={`${inputCls} min-h-[70px]`} value={form.notes} onChange={set('notes')} maxLength={1000} />
        </Field>

        <Notice msg={msg} />
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={btnGhost} onClick={onClose}>Cancel</button>
          <button type="submit" className={btnPrimary} disabled={saving}><Save className="w-3.5 h-3.5" />{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}

export function PlacementRecordsView() {
  const { can } = useAuth();
  const [tab, setTab] = useState('job');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({ status: {}, kind: {} });
  const [summary, setSummary] = useState({});
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, sum] = await Promise.all([
        placementModel.list({ kind: tab, status, q: query }),
        placementModel.summary()
      ]);
      setRows(list.data || []);
      setTotal(list.total || 0);
      setCounts(list.counts || { status: {}, kind: {} });
      setSummary(sum);
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, [tab, status, query]);

  useEffect(() => { load(); }, [load]);

  const remove = async (row) => {
    if (!window.confirm(`Delete ${row.company} record${row.studentName ? ` for ${row.studentName}` : ''}?`)) return;
    try {
      await placementModel.remove(row._id);
      setMsg({ type: 'ok', text: 'Record deleted.' });
      load();
    } catch (err) {
      setMsg({ type: 'error', text: err.message });
    }
  };

  const statuses = STATUS_BY_KIND[tab];
  const isVisit = tab === 'industry_visit';
  const upcoming = summary.upcomingInterviews || [];
  const canEdit = can('placements', 'edit');
  const canDelete = can('placements', 'delete');
  const tabTotal = useMemo(() => statuses.reduce((n, s) => n + (counts.status?.[s] || 0), 0), [statuses, counts]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-black text-slate-900 dark:text-white">HR &amp; Placement</h2>
          <p className="text-[11px] font-semibold text-slate-500">Jobs, internships and industry visits of your students</p>
        </div>
        <div className="flex gap-2">
          <button className={btnGhost} onClick={load}><RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />Refresh</button>
          {can('placements', 'add') && <button className={btnPrimary} onClick={() => setEditing({ kind: tab })}><Plus className="w-3.5 h-3.5" />Add record</button>}
        </div>
      </div>

      <Notice msg={msg} />

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <SummaryCard icon={Award} label="Placed" value={summary.placed ?? '—'} tone="bg-emerald-50 text-emerald-600" />
        <SummaryCard icon={TrendingUp} label="Average package" value={lpa(summary.avgPackage)} tone="bg-blue-50 text-blue-600" />
        <SummaryCard icon={TrendingUp} label="Highest package" value={lpa(summary.highestPackage)} tone="bg-violet-50 text-violet-600" />
        <SummaryCard icon={Building2} label="Companies" value={summary.companies ?? '—'} tone="bg-amber-50 text-amber-600" />
        <SummaryCard icon={CalendarClock} label="Interviews (14 days)" value={upcoming.length} tone="bg-rose-50 text-rose-600" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_300px] gap-4">
        <div className={`${card} p-4 space-y-3 min-w-0`}>
          <div className="flex flex-wrap items-center gap-2">
            {TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => { setTab(t.key); setStatus(''); }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${tab === t.key ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}
              >
                <t.icon className="w-3.5 h-3.5" />{t.label}
                <span className={`ml-0.5 px-1.5 rounded-md text-[10px] ${tab === t.key ? 'bg-white/20' : 'bg-white dark:bg-slate-900'}`}>{counts.kind?.[t.key] || 0}</span>
              </button>
            ))}
            <div className="relative ml-auto">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input className="pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:border-blue-500 w-56" placeholder="Search student or company" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button onClick={() => setStatus('')} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${status === '' ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>All {tabTotal}</button>
            {statuses.map((s) => (
              <button key={s} onClick={() => setStatus(s)} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${status === s ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
                {STATUS_LABEL[s]} {counts.status?.[s] || 0}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-[10px] uppercase tracking-wider text-slate-400 text-left">
                  <th className="font-black py-2 pr-2">{isVisit ? 'Batch / student' : 'Student'}</th>
                  <th className="font-black py-2 px-2">Company</th>
                  <th className="font-black py-2 px-2">{isVisit ? 'Topic' : 'Role'}</th>
                  {!isVisit && <th className="font-black py-2 px-2">{tab === 'internship' ? 'Stipend' : 'Package'}</th>}
                  <th className="font-black py-2 px-2">Status</th>
                  <th className="font-black py-2 px-2">Date</th>
                  <th className="font-black py-2 px-2">Branch</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {!loading && rows.length === 0 && (
                  <tr><td colSpan={8} className="py-10 text-center text-xs font-semibold text-slate-400">No records yet</td></tr>
                )}
                {rows.map((r) => (
                  <tr key={r._id} className="border-t border-slate-100 dark:border-slate-800 align-top">
                    <td className="py-2 pr-2">
                      {r.studentName ? (
                        <>
                          <div className="font-bold text-slate-800 dark:text-slate-100">{r.studentName}</div>
                          <div className="text-[10px] text-slate-400">{r.studentId}</div>
                        </>
                      ) : null}
                      {r.batchCode && (
                        <div className="flex items-center gap-1 text-[11px] font-bold text-slate-600 dark:text-slate-300"><Users className="w-3 h-3" />{r.batchCode} <span className="font-semibold text-slate-400">{r.batchName}</span></div>
                      )}
                    </td>
                    <td className="py-2 px-2 font-bold text-slate-800 dark:text-slate-100">{r.company}</td>
                    <td className="py-2 px-2 text-slate-600 dark:text-slate-300">{r.role || '—'}</td>
                    {!isVisit && <td className="py-2 px-2 font-semibold">{lpa(r.packageLpa)}</td>}
                    <td className="py-2 px-2"><StatusChip status={r.status} /></td>
                    <td className="py-2 px-2 whitespace-nowrap text-slate-600 dark:text-slate-300">{fmtDay(r.eventDate)}</td>
                    <td className="py-2 px-2 text-slate-500">{r.branchCode}</td>
                    <td className="py-2 pl-2 whitespace-nowrap text-right">
                      {canEdit && <button onClick={() => setEditing(r)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" title="Edit" aria-label="Edit"><Pencil className="w-3.5 h-3.5" /></button>}
                      {canDelete && <button onClick={() => remove(r)} className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer" title="Delete" aria-label="Delete"><Trash2 className="w-3.5 h-3.5" /></button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {total > rows.length && <div className="text-[11px] font-semibold text-slate-400">Showing {rows.length} of {total}. Narrow the search to see others.</div>}
        </div>

        <div className={`${card} p-4 h-fit`}>
          <div className="flex items-center gap-2 mb-3">
            <CalendarClock className="w-4 h-4 text-rose-600" />
            <h3 className="text-xs font-black text-slate-900 dark:text-white">Upcoming interviews</h3>
          </div>
          {upcoming.length === 0 && <div className="text-[11px] font-semibold text-slate-400">No interviews in the next 14 days.</div>}
          <div className="space-y-2">
            {upcoming.map((u) => (
              <div key={u._id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">{u.studentName || '—'}</div>
                <div className="text-[11px] font-semibold text-slate-500">{u.company}{u.role ? ` · ${u.role}` : ''}</div>
                <div className="text-[10px] font-bold text-rose-600 mt-0.5">{fmtDayTime(u.eventDate)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {editing && (
        <RecordForm
          record={editing._id ? editing : null}
          defaultKind={editing.kind || tab}
          onClose={() => setEditing(null)}
          onSaved={(text) => { setEditing(null); setMsg({ type: 'ok', text }); load(); }}
        />
      )}
    </div>
  );
}

export default PlacementRecordsView;
