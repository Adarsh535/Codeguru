import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, X, BadgeCheck, Phone, Mail, MapPin, Save, RefreshCw, Trash2 } from 'lucide-react';
import { studentModel } from '../models/studentModel';
import { realtimeAdminService } from '../services/realtimeAdminService';
import { useAuth } from '../context/AuthContext';

const STATUS_LABELS = {
  registered: 'Registered',
  admitted: 'Admitted',
  active: 'Active',
  completed: 'Completed',
  dropped: 'Dropped'
};
const STATUS_STYLES = {
  registered: 'bg-slate-100 text-slate-700',
  admitted: 'bg-blue-50 text-blue-700',
  active: 'bg-emerald-50 text-emerald-700',
  completed: 'bg-violet-50 text-violet-700',
  dropped: 'bg-rose-50 text-rose-700'
};

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const toInputDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

// ==========================================
// STUDENTS: registered via WhatsApp OTP, each with a Code Guru ID
// ==========================================
export function StudentsView() {
  const { can } = useAuth();
  const canDelete = can('students', 'delete');
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [statusCounts, setStatusCounts] = useState({});
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteErr, setDeleteErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await studentModel.list({ search: query, status, page });
      setRows(res.data || []);
      setTotal(res.total || 0);
      setPages(res.pages || 1);
      setStatusCounts(res.statusCounts || {});
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [query, status, page]);

  useEffect(() => { load(); }, [load]);

  // New registrations appear live
  useEffect(() => realtimeAdminService.subscribe('students_updated', () => load()), [load]);

  // Debounce search box
  useEffect(() => {
    const t = setTimeout(() => { setPage(1); setQuery(search.trim()); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const allCount = Object.values(statusCounts).reduce((a, b) => a + b, 0);

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteErr('');
    try {
      await studentModel.remove(deleting.id);
      if (selectedId === deleting.id) setSelectedId(null);
      setDeleting(null);
      load();
    } catch (e) {
      setDeleteErr(e.message);
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs">
        <div>
          <h1 className="text-xl font-black text-slate-900 tracking-tight">Students</h1>
          <p className="text-xs font-semibold text-slate-500">Registered on the website with WhatsApp OTP. Every student has a permanent Code Guru ID.</p>
        </div>
        <button onClick={load} className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200/80 shadow-2xs overflow-x-auto">
          {[['', `All (${allCount})`], ...Object.entries(STATUS_LABELS).map(([k, v]) => [k, `${v} (${statusCounts[k] || 0})`])].map(([key, label]) => (
            <button
              key={key || 'all'}
              onClick={() => { setStatus(key); setPage(1); }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${status === key ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, Student ID or mobile..."
            className="w-full pl-10 pr-4 py-2 rounded-2xl bg-white border border-slate-200 text-xs font-medium focus:outline-none focus:border-blue-500 shadow-2xs"
          />
        </div>
      </div>

      {error && <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">{error}</div>}

      <div className="bg-white rounded-3xl border border-slate-200/80 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200/80 text-[11px] font-black uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3">Student ID</th>
                <th className="px-5 py-3">Name</th>
                <th className="px-5 py-3">Mobile</th>
                <th className="px-5 py-3">City</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Registered</th>
                <th className="px-5 py-3">Last login</th>
                {canDelete && <th className="px-5 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading && rows.length === 0 ? (
                <tr><td colSpan={canDelete ? 8 : 7} className="px-5 py-10 text-center text-slate-400 font-semibold">Loading students...</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={canDelete ? 8 : 7} className="px-5 py-10 text-center text-slate-400 font-semibold">No students found. Students appear here after they verify their mobile number on the website.</td></tr>
              ) : rows.map((s) => (
                <tr key={s.id} onClick={() => setSelectedId(s.id)} className="hover:bg-blue-50/40 cursor-pointer">
                  <td className="px-5 py-3 font-mono font-bold text-blue-700 whitespace-nowrap">{s.studentId || '—'}</td>
                  <td className="px-5 py-3 font-bold text-slate-900">
                    {s.name}
                    {!s.isActive && <span className="ml-2 px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-black">BLOCKED</span>}
                  </td>
                  <td className="px-5 py-3 font-semibold text-slate-700 whitespace-nowrap">+91 {s.phone}</td>
                  <td className="px-5 py-3 text-slate-600">{s.city || '—'}</td>
                  <td className="px-5 py-3"><span className={`px-2 py-1 rounded-lg font-bold ${STATUS_STYLES[s.status] || STATUS_STYLES.registered}`}>{STATUS_LABELS[s.status] || s.status}</span></td>
                  <td className="px-5 py-3 text-slate-600 whitespace-nowrap">{fmtDate(s.createdAt)}</td>
                  <td className="px-5 py-3 text-slate-600 whitespace-nowrap">{fmtDate(s.lastLoginAt)}</td>
                  {canDelete && (
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setDeleteErr(''); setDeleting(s); }}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                        title={`Delete ${s.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100 text-xs font-semibold text-slate-500">
          <span>{total} student{total === 1 ? '' : 's'}</span>
          <div className="flex items-center gap-2">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer">Prev</button>
            <span>Page {page} / {pages}</span>
            <button disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="px-3 py-1 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer">Next</button>
          </div>
        </div>
      </div>

      {selectedId && (
        <StudentDrawer id={selectedId} onClose={() => setSelectedId(null)} onSaved={load} />
      )}

      {deleting && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm" onMouseDown={() => (deleteBusy ? null : setDeleting(null))}>
          <div className="w-full max-w-md bg-white rounded-3xl p-5 shadow-2xl space-y-4" onMouseDown={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-black text-slate-900">Delete student</h3>
            <p className="text-xs font-semibold text-slate-600">
              Delete <b>{deleting.name}</b> ({deleting.studentId || `+91 ${deleting.phone}`}) permanently? This cannot be undone.
            </p>
            <div className="flex items-center gap-3">
              <button
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                disabled={deleteBusy}
                onClick={confirmDelete}
              >
                <Trash2 className="w-3.5 h-3.5" />{deleteBusy ? 'Deleting...' : 'Yes, delete'}
              </button>
              <button className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer hover:bg-slate-50" disabled={deleteBusy} onClick={() => setDeleting(null)}>Cancel</button>
            </div>
            {deleteErr && <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-100 text-rose-700 text-xs font-bold">{deleteErr}</div>}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

function PhotoBox({ id }) {
  const [photo, setPhoto] = useState(undefined);
  const [msg, setMsg] = useState('');
  const load = useCallback(() => {
    studentModel.photo(id).then((p) => setPhoto((old) => { if (old?.url) URL.revokeObjectURL(old.url); return p; })).catch(() => setPhoto(null));
  }, [id]);
  useEffect(() => { load(); }, [load]);
  const act = async (body) => {
    setMsg('');
    try { const r = await studentModel.setPhoto(id, body); setMsg(r.message); load(); } catch (e) { setMsg(e.message); }
  };
  return (
    <div className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
      <div className="w-16 h-20 rounded-lg overflow-hidden bg-slate-200 shrink-0 flex items-center justify-center text-[9px] font-bold text-slate-400 text-center">
        {photo?.url ? <img src={photo.url} alt="ID card photo" className="w-full h-full object-cover" /> : photo === undefined ? '…' : 'No photo'}
      </div>
      <div className="text-[11px] space-y-1.5">
        <div className="font-black text-slate-700">ID-card photo</div>
        {photo ? (
          <>
            <div className={photo.locked ? 'text-indigo-600 font-bold' : 'text-slate-500'}>{photo.locked ? 'Locked — student cannot change it' : 'Student can still change it'}</div>
            <div className="flex flex-wrap gap-1.5">
              <button onClick={() => act({ locked: !photo.locked })} className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white font-bold cursor-pointer hover:border-blue-400">{photo.locked ? 'Unlock' : 'Approve & lock'}</button>
              <button onClick={() => act({ remove: true })} className="px-2.5 py-1 rounded-lg border border-rose-200 bg-white text-rose-700 font-bold cursor-pointer">Remove</button>
            </div>
          </>
        ) : <div className="text-slate-500">The student adds it from My Batch → ID Card.</div>}
        {msg && <div className="text-slate-600 font-semibold">{msg}</div>}
      </div>
    </div>
  );
}

function StudentDrawer({ id, onClose, onSaved }) {
  const [student, setStudent] = useState(null);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    studentModel.get(id)
      .then((s) => {
        if (!alive) return;
        setStudent(s);
        setForm({
          name: s.name || '',
          legalName: s.legalName || '',
          email: s.email || '',
          address: s.address || '',
          city: s.city || '',
          state: s.state || '',
          aadhaarLast4: s.aadhaarLast4 || '',
          status: s.status || 'registered',
          accessValidTill: toInputDate(s.accessValidTill),
          isActive: s.isActive !== false
        });
      })
      .catch((err) => alive && setError(err.message));
    return () => { alive = false; };
  }, [id]);

  const save = async () => {
    setSaving(true);
    setMsg('');
    setError('');
    try {
      const updated = await studentModel.update(id, { ...form, accessValidTill: form.accessValidTill || null });
      setStudent((prev) => ({ ...prev, ...updated }));
      setMsg('Saved');
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const field = (key, label, props = {}) => (
    <label className="block">
      <span className="text-[11px] font-bold text-slate-500">{label}</span>
      <input
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold focus:outline-none focus:border-blue-500"
        {...props}
      />
    </label>
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40" onClick={onClose}>
      <div className="w-full max-w-lg h-full bg-white shadow-2xl overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-white border-b border-slate-100 px-6 py-4 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 text-blue-700 font-mono font-black text-sm">
              <BadgeCheck className="w-4 h-4" /> {student?.studentId || '...'}
            </div>
            <div className="text-lg font-black text-slate-900">{student?.name || 'Loading...'}</div>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"><X className="w-4 h-4" /></button>
        </div>

        {error && <div className="m-6 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">{error}</div>}

        {student && form && (
          <div className="p-6 space-y-6">
            <div className="grid grid-cols-1 gap-2 text-xs font-semibold text-slate-700">
              <div className="flex items-center gap-2"><Phone className="w-3.5 h-3.5 text-slate-400" /> +91 {student.phone} <span className="text-emerald-600">(verified {fmtDate(student.phoneVerifiedAt)})</span></div>
              {student.email && <div className="flex items-center gap-2"><Mail className="w-3.5 h-3.5 text-slate-400" /> {student.email}</div>}
              {student.city && <div className="flex items-center gap-2"><MapPin className="w-3.5 h-3.5 text-slate-400" /> {student.city}{student.state ? `, ${student.state}` : ''}</div>}
              <div className="text-slate-500">Branch: {student.branchCode || '—'} · Lead: {student.leadId || '—'} · Last login {fmtDate(student.lastLoginAt)}</div>
            </div>
            {!student.limited && <PhotoBox id={id} />}

            <div className="space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">Admission details</h3>
              <div className="grid grid-cols-2 gap-3">
                {field('name', 'Display name')}
                {field('legalName', 'Legal name (as on Aadhaar)')}
                {field('email', 'Email', { type: 'email' })}
                {field('aadhaarLast4', 'Aadhaar last 4 digits', { maxLength: 4, inputMode: 'numeric' })}
                <div className="col-span-2">{field('address', 'Address')}</div>
                {field('city', 'City')}
                {field('state', 'State')}
                <label className="block">
                  <span className="text-[11px] font-bold text-slate-500">Status</span>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold focus:outline-none focus:border-blue-500 bg-white"
                  >
                    {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </label>
                {field('accessValidTill', 'Portal access till (blank = no limit)', { type: 'date' })}
              </div>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
                Account active (untick to block login and log out all devices)
              </label>
              <div className="flex items-center gap-3">
                <button onClick={save} disabled={saving} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer">
                  <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save'}
                </button>
                {msg && <span className="text-xs font-bold text-emerald-600">{msg}</span>}
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">Enrollments ({student.enrollments?.length || 0})</h3>
              {(student.enrollments || []).length === 0 ? (
                <p className="text-xs text-slate-400 font-semibold">No enrollment yet.</p>
              ) : student.enrollments.map((e) => (
                <div key={e._id} className="p-3 rounded-xl border border-slate-200 text-xs">
                  <div className="font-bold text-slate-900">{e.courseName}</div>
                  <div className="text-slate-500">Batch {e.batchCode} · {e.status} · Fee {e.fee} ({e.feeStatus})</div>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">Enquiries ({student.leads?.length || 0})</h3>
              {(student.leads || []).map((l) => (
                <div key={l._id} className="p-3 rounded-xl border border-slate-200 text-xs">
                  <div className="font-bold text-slate-900">{l.leadId} · {l.course}</div>
                  <div className="text-slate-500">{l.status} · {fmtDate(l.createdAt)}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
