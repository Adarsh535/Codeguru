/**
 * ============================================================================
 * VIEWS: BRANCHES, STAFF & ACCESS, ROLES, AUDIT LOGS (AccessViews.jsx)
 * ============================================================================
 * Phase 2 of the portal plan. Layout follows the "Branch, Staff aur Access"
 * design: branch cards on top, staff table, and an access panel on the right.
 * The backend enforces every rule; these screens only hide what the logged-in
 * staff member cannot do.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Building2, UserPlus, Plus, X, Save, RefreshCw, ShieldCheck, ShieldOff, KeyRound, Search, Trash2, Lock,
  Eye, EyeOff, Copy, Check, MapPin
} from 'lucide-react';
import { accessModel } from '../models/accessModel';
import { useAuth } from '../context/AuthContext';

const ACTION_LABELS = { view: 'View', add: 'Add', edit: 'Edit', delete: 'Delete' };
const ACTIONS = ['view', 'add', 'edit', 'delete'];

const fmtDate = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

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

/** Module × action grid. `value` = { leads: ['view','add'] } */
function PermissionMatrix({ modules, value, onChange, readOnly, limit }) {
  const toggle = (key, action) => {
    const cur = new Set(value?.[key] || []);
    if (cur.has(action)) {
      cur.delete(action);
      if (action === 'view') cur.clear(); // no view → nothing
    } else {
      cur.add(action);
      cur.add('view'); // any action implies view
    }
    const next = { ...(value || {}) };
    if (cur.size) next[key] = ACTIONS.filter((a) => cur.has(a));
    else delete next[key];
    onChange?.(next);
  };
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-[10px] uppercase tracking-wider text-slate-400">
            <th className="text-left font-black py-2 pr-2">Module</th>
            {ACTIONS.map((a) => <th key={a} className="font-black py-2 px-1 text-center">{ACTION_LABELS[a]}</th>)}
          </tr>
        </thead>
        <tbody>
          {modules.map((m) => (
            <tr key={m.key} className="border-t border-slate-100 dark:border-slate-800">
              <td className="py-1.5 pr-2">
                <div className="font-bold text-slate-800 dark:text-slate-100">{m.label}</div>
                <div className="text-[10px] text-slate-400">{m.labelHi}</div>
              </td>
              {ACTIONS.map((a) => {
                const checked = (value?.[m.key] || []).includes(a);
                const allowed = !limit || limit.isOwner || (limit.permissions?.[m.key] || []).includes(a);
                return (
                  <td key={a} className="text-center">
                    <input
                      type="checkbox"
                      className="w-4 h-4 accent-blue-600 cursor-pointer disabled:cursor-not-allowed"
                      checked={checked}
                      disabled={readOnly || (!allowed && !checked)}
                      title={!allowed ? 'You do not have this access yourself' : ''}
                      onChange={() => toggle(m.key, a)}
                      aria-label={`${m.label} ${ACTION_LABELS[a]}`}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// BRANCHES
// ---------------------------------------------------------------------------

function BranchForm({ branch, staff, onClose, onSaved }) {
  const [form, setForm] = useState({
    title: branch?.title || '',
    code: branch?.code || '',
    city: branch?.city || '',
    address: branch?.address || '',
    phone: branch?.phone || '',
    email: branch?.email || '',
    gstNo: branch?.gstNo || '',
    billSeries: branch?.billSeries || '',
    managerId: branch?.managerId || '',
    isActive: branch?.isActive !== false,
    location: Number.isFinite(branch?.lat) && Number.isFinite(branch?.lng) ? `${branch.lat}, ${branch.lng}` : '',
    punchRadiusM: branch?.punchRadiusM || 150,
    studentPunch: Boolean(branch?.studentPunch)
  });
  const [locating, setLocating] = useState(false);
  const useMyLocation = () => {
    if (!navigator.geolocation) { setMsg({ type: 'error', text: 'This browser cannot share location.' }); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setForm((f) => ({ ...f, location: `${p.coords.latitude.toFixed(6)}, ${p.coords.longitude.toFixed(6)}` })); setLocating(false); setMsg({ type: 'success', text: `Location taken (±${Math.round(p.coords.accuracy)} m). Stand inside the branch for the best result.` }); },
      () => { setLocating(false); setMsg({ type: 'error', text: 'Could not get location. Allow location, or paste it from Google Maps.' }); },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  };
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      const { location, ...rest } = form;
      const payload = { ...rest, managerId: form.managerId || null, punchRadiusM: Number(form.punchRadiusM) || 150 };
      if (location.trim()) {
        const m = location.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
        if (!m) throw new Error('Location must look like 26.792200, 82.199800 (copy it from Google Maps).');
        payload.lat = Number(m[1]);
        payload.lng = Number(m[2]);
      } else {
        payload.lat = null;
        payload.lng = null;
      }
      if (branch?.code) delete payload.code;
      if (branch?._id) await accessModel.updateBranch(branch._id, payload);
      else await accessModel.createBranch(payload);
      onSaved();
      onClose();
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={branch?._id ? `Edit branch: ${branch.title}` : 'New branch'} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Branch name"><input className={inputCls} value={form.title} onChange={set('title')} placeholder="Lucknow" /></Field>
        <Field label="Branch code" hint={branch?.code ? 'Locked: it is part of admission & batch codes' : 'Used in admission & batch codes, e.g. ADM-LKO-0001'}>
          <input className={inputCls} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6) })} disabled={Boolean(branch?.code)} placeholder="LKO" />
        </Field>
        <Field label="City"><input className={inputCls} value={form.city} onChange={set('city')} /></Field>
        <Field label="Phone"><input className={inputCls} value={form.phone} onChange={set('phone')} /></Field>
        <div className="col-span-2"><Field label="Address"><input className={inputCls} value={form.address} onChange={set('address')} /></Field></div>
        <Field label="Email"><input className={inputCls} value={form.email} onChange={set('email')} /></Field>
        <Field label="GST number"><input className={inputCls} value={form.gstNo} onChange={set('gstNo')} placeholder="09AAAAA0000A1Z5" /></Field>
        <Field label="Bill series" hint="Prefix for GST bills, e.g. LKO/25-26/"><input className={inputCls} value={form.billSeries} onChange={set('billSeries')} /></Field>
        <Field label="Branch manager">
          <select className={inputCls} value={form.managerId || ''} onChange={set('managerId')}>
            <option value="">—</option>
            {staff.filter((s) => !s.isOwner).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.roleName})</option>)}
          </select>
        </Field>
        <label className="col-span-2 flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
          <input type="checkbox" checked={form.isActive} onChange={set('isActive')} /> Branch is active
        </label>
        <div className="col-span-2 mt-1 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 grid grid-cols-2 gap-3">
          <div className="col-span-2 text-xs font-black text-slate-800 dark:text-white flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-indigo-600" /> Student punch-in (GPS + selfie)</div>
          <div className="col-span-2">
            <Field label="Branch location (latitude, longitude)" hint="Google Maps → long-press the institute → copy the numbers. Or stand in the branch and tap the button.">
              <div className="flex gap-2">
                <input className={inputCls} value={form.location} onChange={set('location')} placeholder="26.792200, 82.199800" />
                <button type="button" onClick={useMyLocation} disabled={locating} className="shrink-0 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-indigo-400 cursor-pointer disabled:opacity-50">{locating ? 'Locating…' : 'Use my location'}</button>
              </div>
            </Field>
          </div>
          <Field label="Allowed distance (metres)" hint="30–1000. 100–200 m works for most buildings.">
            <input type="number" min={30} max={1000} className={inputCls} value={form.punchRadiusM} onChange={set('punchRadiusM')} />
          </Field>
          <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 self-end pb-2">
            <input type="checkbox" checked={form.studentPunch} onChange={set('studentPunch')} /> Students can self punch-in
          </label>
          {form.location && (
            <a className="col-span-2 text-[11px] font-bold text-indigo-600 underline" href={`https://www.google.com/maps?q=${encodeURIComponent(form.location)}`} target="_blank" rel="noreferrer">Check this point on Google Maps</a>
          )}
        </div>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <button className={btnPrimary} onClick={save} disabled={saving}><Save className="w-3.5 h-3.5" />{saving ? 'Saving...' : 'Save branch'}</button>
        <Notice msg={msg} />
      </div>
    </Modal>
  );
}

function BranchCards({ branches, onEdit, canEdit }) {
  if (!branches.length) {
    return <div className={`${card} p-4 text-xs font-semibold text-slate-500`}>No branches yet. Add your first branch (e.g. Ayodhya, code AYD).</div>;
  }
  return (
    <section className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
      {branches.map((b) => (
        <button
          key={b._id}
          type="button"
          onClick={() => canEdit && onEdit(b)}
          className={`${card} p-4 text-left flex flex-col gap-1 ${canEdit ? 'hover:border-blue-300 cursor-pointer' : 'cursor-default'} ${b.isActive === false ? 'opacity-60' : ''}`}
        >
          <div className="flex items-center justify-between">
            <b className="text-sm text-slate-900 dark:text-white">{b.title}</b>
            <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${b.code ? 'bg-indigo-50 text-indigo-700' : 'bg-amber-50 text-amber-700'}`}>{b.code || 'NO CODE'}</span>
          </div>
          <div className="text-[11px] font-semibold text-slate-500">Manager: {b.managerName || '—'}</div>
          <div className="text-[11px] font-semibold text-slate-500">{b.staffCount} staff · {b.studentCount} students</div>
          <div className={`text-[10px] font-bold ${b.studentPunch ? 'text-emerald-700' : 'text-slate-400'}`}>{b.studentPunch ? `Student punch-in on · ${b.punchRadiusM || 150} m` : 'Student punch-in off'}</div>
          {!b.code && <div className="text-[10px] font-bold text-amber-700">Set a code so staff and students can be linked</div>}
        </button>
      ))}
    </section>
  );
}

export function BranchesView() {
  const { can } = useAuth();
  const [branches, setBranches] = useState([]);
  const [staff, setStaff] = useState([]);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      setBranches(await accessModel.branches());
      if (can('staff', 'view')) setStaff(await accessModel.staff().catch(() => []));
    } catch (e) {
      setError(e.message);
    }
  }, [can]);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white">Branches</h1>
          <p className="text-xs font-semibold text-slate-500">Branch code goes into admission &amp; batch codes (ADM-AYD-0001) and decides which data each staff member sees.</p>
        </div>
        <div className="flex gap-2">
          <button className={btnGhost} onClick={load}><RefreshCw className="w-3.5 h-3.5" />Refresh</button>
          {can('branches', 'add') && <button className={btnPrimary} onClick={() => setEditing({})}><Plus className="w-3.5 h-3.5" />New branch</button>}
        </div>
      </div>
      {error && <Notice msg={{ type: 'error', text: error }} />}
      <BranchCards branches={branches} onEdit={setEditing} canEdit={can('branches', 'edit')} />
      {editing && <BranchForm branch={editing} staff={staff} onClose={() => setEditing(null)} onSaved={load} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// STAFF & ACCESS
// ---------------------------------------------------------------------------

const randomPassword = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const arr = new Uint32Array(12);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
};

function AddStaffForm({ roles, rolesStatus = {}, onRetry, branches, me, onClose, onSaved }) {
  const assignable = roles.filter((r) => r.assignable);
  const fixedBranch = !me.isOwner && me.branchScope !== 'all' ? me.branchCode : '';
  const [form, setForm] = useState({
    name: '', email: '', phone: '', password: randomPassword(),
    roleId: assignable[0]?._id || '', branchCode: fixedBranch || branches.find((b) => b.code)?.code || '', canGrant: false
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const [created, setCreated] = useState(null);
  const role = roles.find((r) => r._id === form.roleId);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  // Roles/branches may arrive after the form opened: fill the empty defaults then
  const firstRoleId = assignable[0]?._id || '';
  const firstBranch = fixedBranch || branches.find((b) => b.code)?.code || '';
  useEffect(() => {
    setForm((f) => ({
      ...f,
      roleId: f.roleId || firstRoleId,
      branchCode: f.branchCode || firstBranch
    }));
  }, [firstRoleId, firstBranch]);

  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      await accessModel.createStaff({ ...form, branchCode: role?.branchScope === 'all' && !form.branchCode ? '' : form.branchCode });
      setCreated({ email: form.email, password: form.password, name: form.name });
      onSaved();
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  if (created) {
    return (
      <Modal title="Staff added" onClose={onClose}>
        <p className="text-xs font-semibold text-slate-600 mb-3">{created.name} can now log in to this admin panel. Share these details with them privately. The password is shown only once.</p>
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 text-xs font-mono space-y-1">
          <div>Email: <b>{created.email}</b></div>
          <div>Password: <b>{created.password}</b></div>
        </div>
        <button className={`${btnPrimary} mt-4`} onClick={onClose}>Done</button>
      </Modal>
    );
  }

  if (rolesStatus.loading && !roles.length) {
    return (
      <Modal title="Add staff" onClose={onClose}>
        <p className="text-xs font-semibold text-slate-600 flex items-center gap-2"><RefreshCw className="w-3.5 h-3.5 animate-spin" />Loading roles…</p>
      </Modal>
    );
  }

  if (rolesStatus.error && !roles.length) {
    return (
      <Modal title="Add staff" onClose={onClose}>
        <Notice msg={{ type: 'error', text: `Roles could not be loaded: ${rolesStatus.error}` }} />
        <button className={`${btnPrimary} mt-3`} onClick={onRetry}><RefreshCw className="w-3.5 h-3.5" />Retry</button>
      </Modal>
    );
  }

  if (!assignable.length) {
    return (
      <Modal title="Add staff" onClose={onClose}>
        <p className="text-xs font-semibold text-slate-600">
          {roles.length
            ? 'There is no role you are allowed to give. A role must have the same or less access than you. Ask the owner to create a smaller role, or to give you more access.'
            : 'No roles exist yet. Open Roles & Permissions and create one first.'}
        </p>
      </Modal>
    );
  }

  return (
    <Modal title="Add staff" onClose={onClose} wide>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Full name"><input className={inputCls} value={form.name} onChange={set('name')} /></Field>
        <Field label="Mobile"><input className={inputCls} value={form.phone} onChange={set('phone')} inputMode="numeric" maxLength={10} /></Field>
        <Field label="Login email"><input className={inputCls} value={form.email} onChange={set('email')} type="email" /></Field>
        <Field label="Password" hint="At least 8 characters. Auto-generated; you can change it.">
          <div className="flex gap-2">
            <input className={inputCls} value={form.password} onChange={set('password')} />
            <button type="button" className={`${btnGhost} mt-1`} onClick={() => setForm({ ...form, password: randomPassword() })} title="New password"><RefreshCw className="w-3.5 h-3.5" /></button>
          </div>
        </Field>
        <Field label="Role">
          <select className={inputCls} value={form.roleId} onChange={set('roleId')}>
            {assignable.map((r) => <option key={r._id} value={r._id}>{r.name}{r.branchScope === 'all' ? ' (all branches)' : ''}</option>)}
          </select>
        </Field>
        <Field label="Branch" hint={fixedBranch ? 'You can add staff to your own branch only' : role?.branchScope === 'all' ? 'This role sees all branches' : ''}>
          <select className={inputCls} value={form.branchCode} onChange={set('branchCode')} disabled={Boolean(fixedBranch)}>
            {role?.branchScope === 'all' && <option value="">All branches</option>}
            {branches.filter((b) => b.code).map((b) => <option key={b.code} value={b.code}>{b.title} ({b.code})</option>)}
          </select>
        </Field>
      </div>
      {me.canGrant && (
        <label className="mt-3 flex gap-2.5 items-start p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-xs">
          <input type="checkbox" checked={form.canGrant} onChange={set('canGrant')} className="mt-0.5 w-4 h-4" />
          <span><b>Power to give access</b><br /><span className="text-slate-600 dark:text-slate-300">Can add staff below them, but never more than their own access.</span></span>
        </label>
      )}
      {role && (
        <div className="mt-4">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-1">Access with this role</div>
          <PermissionMatrix modules={roles.modules} value={role.permissions} readOnly />
        </div>
      )}
      <div className="mt-4 flex items-center gap-3">
        <button className={btnPrimary} onClick={save} disabled={saving}><UserPlus className="w-3.5 h-3.5" />{saving ? 'Adding...' : 'Add staff'}</button>
        <Notice msg={msg} />
      </div>
    </Modal>
  );
}

function StaffPanel({ person, roles, branches, me, modules, onSaved }) {
  const [form, setForm] = useState({});
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    setForm({ roleId: person.roleId || '', branchCode: person.branchCode || '', canGrant: person.canGrant, name: person.name, phone: person.phone });
    setNewPassword('');
    setMsg(null);
  }, [person]);

  const role = roles.find((r) => r._id === form.roleId);
  const roleOptions = roles.filter((r) => r.assignable || r._id === person.roleId);
  const fixedBranch = !me.isOwner && me.branchScope !== 'all' ? me.branchCode : '';
  const editable = person.canManage;

  const run = async (payload, okText) => {
    setSaving(true);
    setMsg(null);
    try {
      const res = await accessModel.updateStaff(person.id, payload);
      setMsg({ type: 'ok', text: okText || res.message });
      setNewPassword('');
      onSaved();
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={`${card} p-4 flex flex-col gap-3`}>
      <div>
        <h2 className="text-sm font-black text-slate-900 dark:text-white">{person.name}'s access</h2>
        <p className="text-[11px] font-semibold text-slate-500">{person.roleName} · {person.branchCode || 'All branches'} · {person.email}</p>
        {person.blocked && <p className="mt-1 text-[11px] font-bold text-rose-600">Blocked: {person.blockedReason}</p>}
      </div>

      {editable ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Role">
              <select className={inputCls} value={form.roleId || ''} onChange={(e) => setForm({ ...form, roleId: e.target.value })}>
                {!form.roleId && <option value="">Choose a role</option>}
                {roleOptions.map((r) => <option key={r._id} value={r._id}>{r.name}</option>)}
              </select>
            </Field>
            <Field label="Branch">
              <select className={inputCls} value={form.branchCode || ''} onChange={(e) => setForm({ ...form, branchCode: e.target.value })} disabled={Boolean(fixedBranch)}>
                {role?.branchScope === 'all' && <option value="">All branches</option>}
                {branches.filter((b) => b.code).map((b) => <option key={b.code} value={b.code}>{b.title} ({b.code})</option>)}
              </select>
            </Field>
          </div>
          {me.canGrant && (
            <label className="flex gap-2.5 items-start p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-xs">
              <input type="checkbox" checked={Boolean(form.canGrant)} onChange={(e) => setForm({ ...form, canGrant: e.target.checked })} className="mt-0.5 w-4 h-4" />
              <span><b>Power to give access</b><br /><span className="text-slate-600 dark:text-slate-300">Can add staff below them, but never more than their own access.</span></span>
            </label>
          )}
        </>
      ) : (
        <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" />{person.isSelf ? 'This is you. Ask your manager or the owner to change your access.' : person.isOwner ? 'Owner account.' : 'Only the person who added them (or above) can change this.'}</p>
      )}

      <div>
        <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-1">
          {editable && role && form.roleId !== person.roleId ? `Access with ${role.name}` : 'Current access'}
        </div>
        <PermissionMatrix modules={modules} value={editable && role && form.roleId !== person.roleId ? role.permissions : person.permissions} readOnly />
        <p className="mt-1 text-[10px] font-semibold text-slate-400">To change what a role can do, edit it in Roles &amp; Permissions.</p>
      </div>

      {editable && (
        <>
          <div className="flex flex-wrap gap-2">
            <button className={`${btnPrimary} flex-1`} disabled={saving} onClick={() => run({ roleId: form.roleId, branchCode: form.branchCode, canGrant: Boolean(form.canGrant) })}>
              <Save className="w-3.5 h-3.5" />Save
            </button>
            {person.isActive ? (
              <button
                className="flex items-center gap-2 px-4 py-2 rounded-xl border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-bold cursor-pointer"
                disabled={saving}
                onClick={() => {
                  if (window.confirm(`Withdraw ${person.name}'s access? They and everyone they added will be logged out and blocked.`)) {
                    run({ isActive: false });
                  }
                }}
              >
                <ShieldOff className="w-3.5 h-3.5" />Withdraw access
              </button>
            ) : (
              <button className="flex items-center gap-2 px-4 py-2 rounded-xl border border-emerald-300 text-emerald-700 hover:bg-emerald-50 text-xs font-bold cursor-pointer" disabled={saving} onClick={() => run({ isActive: true }, 'Access given back.')}>
                <ShieldCheck className="w-3.5 h-3.5" />Give access back
              </button>
            )}
          </div>
          <div className="flex gap-2 items-end">
            <Field label="Reset password">
              <input className={inputCls} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="New password (8+ characters)" />
            </Field>
            <button className={btnGhost} disabled={saving || newPassword.length < 8} onClick={() => run({ newPassword }, `Password changed. Tell ${person.name} the new password.`)}>
              <KeyRound className="w-3.5 h-3.5" />Reset
            </button>
          </div>
        </>
      )}
      <Notice msg={msg} />
    </section>
  );
}

/**
 * Owner-only cell: the email + password the staff member logs in with.
 * The password is fetched only when the owner presses the eye (each view is audit-logged).
 */
function StaffLoginCell({ person }) {
  const [shown, setShown] = useState(null); // { email, password, changedBySelf }
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState('');

  const toggle = async (e) => {
    e.stopPropagation();
    if (shown) { setShown(null); return; }
    setLoading(true);
    setErr('');
    try {
      setShown(await accessModel.staffLogin(person.id));
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setLoading(false);
    }
  };
  const copy = (e, what, text) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(text).then(() => { setCopied(what); setTimeout(() => setCopied(''), 1500); }).catch(() => {});
  };

  if (person.isOwner) return <span className="text-slate-400 font-semibold">—</span>;
  const pw = shown?.password || '';
  return (
    <div className="space-y-1 min-w-[170px]" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-1 font-mono text-[11px] text-slate-700 dark:text-slate-200">
        <span className="truncate max-w-[170px]" title={person.email}>{person.email}</span>
        <button type="button" onClick={(e) => copy(e, 'email', person.email)} className="p-0.5 text-slate-400 hover:text-blue-600 cursor-pointer" title="Copy email">
          {copied === 'email' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
        </button>
      </div>
      {person.hasSavedPassword ? (
        <div className="flex items-center gap-1 font-mono text-[11px]">
          <span className={shown ? 'text-slate-900 dark:text-white font-bold' : 'text-slate-400 tracking-widest'}>
            {shown ? (pw || 'not saved') : '••••••••'}
          </span>
          <button type="button" onClick={toggle} disabled={loading} className="p-0.5 text-slate-400 hover:text-blue-600 cursor-pointer" title={shown ? 'Hide password' : 'Show password'}>
            {shown ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
          {shown && pw && (
            <button type="button" onClick={(e) => copy(e, 'pw', pw)} className="p-0.5 text-slate-400 hover:text-blue-600 cursor-pointer" title="Copy password">
              {copied === 'pw' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
            </button>
          )}
        </div>
      ) : (
        <div className="text-[10px] font-semibold text-amber-600" title="Open this staff member and set a new password to save it here">
          {person.passwordSetBy === 'self' ? 'Changed by staff · set new to see' : 'Not saved · set new to see'}
        </div>
      )}
      {err && <div className="text-[10px] font-bold text-rose-600">{err}</div>}
    </div>
  );
}

export function StaffAccessView() {
  const { can, user } = useAuth();
  const me = user?.access || {};
  const [staff, setStaff] = useState([]);
  const [roles, setRoles] = useState([]);
  const [branches, setBranches] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [rolesStatus, setRolesStatus] = useState({ loading: true, error: '' });
  const [adding, setAdding] = useState(false);
  const [editBranch, setEditBranch] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteErr, setDeleteErr] = useState('');

  // Each list loads on its own, so one failing request never empties the others
  const load = useCallback(async () => {
    setError('');
    setRolesStatus((st) => ({ ...st, loading: true, error: '' }));
    const [s, r, b] = await Promise.allSettled([
      accessModel.staff(),
      accessModel.roles(),
      can('branches', 'view') ? accessModel.branches() : Promise.resolve([])
    ]);
    if (s.status === 'fulfilled') setStaff(s.value);
    if (b.status === 'fulfilled') setBranches(b.value);
    if (r.status === 'fulfilled') {
      const roleList = r.value.data || [];
      roleList.modules = r.value.modules || [];
      setRoles(roleList);
      setRolesStatus({ loading: false, error: '' });
    } else {
      setRolesStatus({ loading: false, error: r.reason?.message || 'Could not load roles.' });
    }
    const failed = [s, r, b].find((x) => x.status === 'rejected');
    if (failed) setError(failed.reason?.message || 'Some data could not be loaded. Press Refresh.');
  }, [can]);
  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return staff;
    return staff.filter((s) => [s.name, s.email, s.phone, s.roleName, s.branchCode].some((v) => String(v || '').toLowerCase().includes(q)));
  }, [staff, query]);
  const selected = staff.find((s) => s.id === selectedId) || null;
  const branchName = (code) => (code ? branches.find((b) => b.code === code)?.title || code : 'All branches');
  const canAdd = can('staff', 'add') && me.canGrant;
  const canDelete = can('staff', 'delete');
  const isOwner = Boolean(me.isOwner); // only the Master Admin sees staff login passwords

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteErr('');
    try {
      await accessModel.deleteStaff(deleting.id);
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
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white">Branches, Staff &amp; Access</h1>
          <p className="text-xs font-semibold text-slate-500">Everyone sees only what their access allows.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button className={btnGhost} onClick={load}><RefreshCw className="w-3.5 h-3.5" />Refresh</button>
          {can('branches', 'add') && <button className={btnGhost} onClick={() => setEditBranch({})}><Building2 className="w-3.5 h-3.5" />New branch</button>}
          {canAdd && <button className={btnPrimary} onClick={() => setAdding(true)}><UserPlus className="w-3.5 h-3.5" />Add staff</button>}
        </div>
      </div>

      {error && <Notice msg={{ type: 'error', text: error }} />}
      {can('branches', 'view') && <BranchCards branches={branches} onEdit={setEditBranch} canEdit={can('branches', 'edit')} />}

      <div className="flex flex-wrap gap-4 items-start">
        <section className={`${card} p-4 flex-[999_1_480px] min-w-0`}>
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="text-sm font-black text-slate-900 dark:text-white">Staff and their roles</h2>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold w-48 focus:outline-none focus:border-blue-500" placeholder="Search staff..." value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[640px]">
              <thead>
                <tr className="text-left text-[10px] uppercase tracking-wider text-slate-400">
                  <th className="font-black py-2 px-2">Name</th>
                  {isOwner && <th className="font-black py-2 px-2">Login (email / password)</th>}
                  <th className="font-black py-2 px-2">Role</th>
                  <th className="font-black py-2 px-2">Branch</th>
                  <th className="font-black py-2 px-2">Can give access</th>
                  <th className="font-black py-2 px-2">Added by</th>
                  <th className="font-black py-2 px-2">Status</th>
                  {canDelete && <th className="font-black py-2 px-2 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => setSelectedId(s.id)}
                    className={`border-t border-slate-100 dark:border-slate-800 cursor-pointer ${selectedId === s.id ? 'bg-indigo-50 dark:bg-indigo-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'}`}
                  >
                    <td className="py-2.5 px-2">
                      <div className="font-bold text-slate-900 dark:text-white">{s.name}{s.isSelf && <span className="ml-1 text-[10px] text-blue-600">(you)</span>}</div>
                      <div className="text-[10px] text-slate-400">{s.email}</div>
                    </td>
                    {isOwner && <td className="py-2.5 px-2 align-top"><StaffLoginCell person={s} /></td>}
                    <td className="py-2.5 px-2 font-semibold">{s.roleName}</td>
                    <td className="py-2.5 px-2 font-semibold">{branchName(s.branchCode)}</td>
                    <td className={`py-2.5 px-2 font-bold ${s.canGrant || s.isOwner ? 'text-emerald-700' : 'text-slate-400'}`}>{s.canGrant || s.isOwner ? 'Yes' : 'No'}</td>
                    <td className="py-2.5 px-2 font-semibold">{s.isOwner ? '—' : s.createdByName}</td>
                    <td className="py-2.5 px-2">
                      {!s.isActive ? <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-bold text-[10px]">Withdrawn</span>
                        : s.blocked ? <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-bold text-[10px]" title={s.blockedReason}>Blocked</span>
                          : <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[10px]">Active</span>}
                    </td>
                    {canDelete && (
                      <td className="py-2.5 px-2 text-right">
                        {s.canManage && (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setDeleteErr(''); setDeleting(s); }}
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                            title={`Delete ${s.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
                {!filtered.length && (
                  <tr><td colSpan={(isOwner ? 7 : 6) + (canDelete ? 1 : 0)} className="py-6 text-center text-slate-400 font-semibold">No staff found.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <div className="flex-[1_1_340px] min-w-0">
          {selected ? (
            <StaffPanel person={selected} roles={roles} branches={branches} me={me} modules={roles.modules || []} onSaved={load} />
          ) : (
            <section className={`${card} p-4 text-xs font-semibold text-slate-500`}>Select a staff member to see or change their access.</section>
          )}
        </div>
      </div>

      {adding && <AddStaffForm roles={roles} rolesStatus={rolesStatus} onRetry={load} branches={branches} me={me} onClose={() => setAdding(false)} onSaved={load} />}
      {editBranch && <BranchForm branch={editBranch} staff={staff} onClose={() => setEditBranch(null)} onSaved={load} />}
      {deleting && (
        <Modal title="Delete staff member" onClose={() => (deleteBusy ? null : setDeleting(null))}>
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Delete <b>{deleting.name}</b> ({deleting.email}) permanently? Their login will stop working right away. This cannot be undone.
          </p>
          <div className="mt-4 flex items-center gap-3">
            <button
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              disabled={deleteBusy}
              onClick={confirmDelete}
            >
              <Trash2 className="w-3.5 h-3.5" />{deleteBusy ? 'Deleting...' : 'Yes, delete'}
            </button>
            <button className={btnGhost} disabled={deleteBusy} onClick={() => setDeleting(null)}>Cancel</button>
            {deleteErr && <Notice msg={{ type: 'error', text: deleteErr }} />}
          </div>
        </Modal>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// ROLES & PERMISSIONS
// ---------------------------------------------------------------------------

export function RolesView() {
  const { can, user } = useAuth();
  const me = user?.access || {};
  const [roles, setRoles] = useState([]);
  const [modules, setModules] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = useCallback(async (keepId) => {
    try {
      const r = await accessModel.roles();
      setRoles(r.data || []);
      setModules(r.modules || []);
      const pick = (r.data || []).find((x) => x._id === keepId) || (r.data || [])[0];
      if (pick) {
        setSelectedId(pick._id);
        setDraft({ ...pick });
      }
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const select = (r) => { setSelectedId(r._id); setDraft({ ...r }); setMsg(null); };
  const startNew = () => {
    setSelectedId('new');
    setDraft({ _id: 'new', name: '', description: '', branchScope: 'own', permissions: {}, editable: true, isSystem: false });
    setMsg(null);
  };
  const canCreate = me.isOwner || (me.canGrant && can('staff', 'add'));

  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      const payload = { name: draft.name, description: draft.description, branchScope: draft.branchScope, permissions: draft.permissions, ownBatchesOnly: Boolean(draft.ownBatchesOnly) };
      if (draft._id === 'new') {
        const res = await accessModel.createRole(payload);
        setMsg({ type: 'ok', text: 'Role created.' });
        await load(res.data?._id);
      } else {
        const res = await accessModel.updateRole(draft._id, payload);
        setMsg({ type: 'ok', text: res.message });
        await load(draft._id);
      }
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete role "${draft.name}"?`)) return;
    try {
      await accessModel.deleteRole(draft._id);
      setMsg({ type: 'ok', text: 'Role deleted.' });
      await load();
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white">Roles &amp; Permissions</h1>
          <p className="text-xs font-semibold text-slate-500">A role is a set of access. Changing a role changes it for everyone who has it, right away.</p>
        </div>
        {canCreate && <button className={btnPrimary} onClick={startNew}><Plus className="w-3.5 h-3.5" />New role</button>}
      </div>

      <div className="flex flex-wrap gap-4 items-start">
        <section className={`${card} p-2 flex-[1_1_240px] max-w-sm`}>
          {roles.map((r) => (
            <button
              key={r._id}
              onClick={() => select(r)}
              className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 cursor-pointer ${selectedId === r._id ? 'bg-blue-50 dark:bg-blue-950/50' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'}`}
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{r.name}</div>
                <div className="text-[10px] font-semibold text-slate-400">{r.staffCount} staff · {r.branchScope === 'all' ? 'all branches' : 'own branch'}</div>
              </div>
              {r.isSystem && <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500">BUILT-IN</span>}
            </button>
          ))}
          {selectedId === 'new' && <div className="px-3 py-2.5 rounded-xl bg-blue-50 text-xs font-bold text-blue-700">New role…</div>}
        </section>

        {draft && (
          <section className={`${card} p-4 flex-[999_1_480px] min-w-0 flex flex-col gap-3`}>
            {!draft.editable && (
              <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" />
                {draft.isSystem ? 'Built-in role: only the owner can change it.' : 'Only the person who created this role (or the owner) can change it.'}
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Role name"><input className={inputCls} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} disabled={!draft.editable} /></Field>
              <Field label="Data it can see">
                <select className={inputCls} value={draft.branchScope} onChange={(e) => setDraft({ ...draft, branchScope: e.target.value })} disabled={!draft.editable || (!me.isOwner && me.branchScope !== 'all')}>
                  <option value="own">Own branch only</option>
                  <option value="all">All branches</option>
                </select>
              </Field>
              <div className="col-span-2"><Field label="Description"><input className={inputCls} value={draft.description || ''} onChange={(e) => setDraft({ ...draft, description: e.target.value })} disabled={!draft.editable} /></Field></div>
              <label className="col-span-2 flex items-start gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
                <input type="checkbox" className="mt-0.5 w-4 h-4" checked={Boolean(draft.ownBatchesOnly)} onChange={(e) => setDraft({ ...draft, ownBatchesOnly: e.target.checked })} disabled={!draft.editable} />
                <span><span className="font-bold text-slate-800 dark:text-slate-100">Only their own batches (teacher)</span><span className="block text-[11px] font-semibold text-slate-500">Sees only batches where they are the teacher and only those students. Phone is hidden (98XXXXXX10); no email, address, fees or student editing.</span></span>
              </label>
            </div>
            <PermissionMatrix modules={modules} value={draft.permissions} onChange={(p) => setDraft({ ...draft, permissions: p })} readOnly={!draft.editable} limit={me} />
            {!me.isOwner && draft.editable && <p className="text-[10px] font-semibold text-slate-400">Greyed boxes: you don't have that access yourself, so you can't give it.</p>}
            <div className="flex items-center gap-2 flex-wrap">
              {draft.editable && <button className={btnPrimary} onClick={save} disabled={saving}><Save className="w-3.5 h-3.5" />{saving ? 'Saving...' : 'Save role'}</button>}
              {draft.editable && !draft.isSystem && draft._id !== 'new' && (
                <button className="flex items-center gap-2 px-4 py-2 rounded-xl border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-bold cursor-pointer" onClick={remove}>
                  <Trash2 className="w-3.5 h-3.5" />Delete
                </button>
              )}
              <Notice msg={msg} />
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// AUDIT LOGS
// ---------------------------------------------------------------------------

const ACTION_TEXT = {
  STAFF_CREATE: 'Added staff',
  STAFF_UPDATE: 'Changed staff',
  STAFF_DEACTIVATE: 'Withdrew access',
  STAFF_DELETE: 'Deleted staff',
  STAFF_PASSWORD_VIEW: 'Viewed staff password',
  STAFF_ATTENDANCE: 'Changed staff attendance',
  SALARY_PROFILE: 'Set staff salary / rules',
  SALARY_GENERATE: 'Made month salary',
  SALARY_EDIT: 'Changed a salary',
  SALARY_APPROVE: 'Approved a salary',
  SALARY_PAY: 'Paid salary',
  SALARY_PAYMENT_DELETE: 'Deleted a salary payment',
  SALARY_ADVANCE: 'Salary advance',
  SALARY_QUERY: 'Salary question',
  ASSESSMENT_SAVE: 'Saved test / marks',
  ASSESSMENT_DELETE: 'Deleted a test',
  STUDENT_NOTE: 'Student progress note',
  STUDENT_NOTE_REVIEW: 'Course complete reviewed',
  ROLE_CREATE: 'Created role',
  ROLE_UPDATE: 'Changed role',
  ROLE_DELETE: 'Deleted role',
  BRANCH_CREATE: 'Added branch',
  BRANCH_UPDATE: 'Changed branch',
  BRANCH_DELETE: 'Deleted branch',
  STUDENT_UPDATE: 'Changed student',
  STUDENT_DELETE: 'Deleted student',
  LEAD_UPDATE: 'Updated enquiry',
  LEAD_DELETE: 'Deleted enquiry',
  ENROLLMENT_DELETE: 'Deleted enrollment',
  CREDENTIAL_UPDATE: 'Changed login details',
  SECURITY_LOCKOUT: 'Account locked (wrong passwords)',
  SETTINGS_UPDATE: 'Changed settings',
  CONTENT_EDIT: 'Edited content'
};

export function AuditLogsView() {
  const [rows, setRows] = useState([]);
  const [actions, setActions] = useState([]);
  const [action, setAction] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [open, setOpen] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const res = await accessModel.auditLogs({ action, q, page });
      setRows(res.data || []);
      setTotal(res.total || 0);
      setActions(res.actions || []);
    } catch (e) {
      setError(e.message);
    }
  }, [action, q, page]);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const pages = Math.max(1, Math.ceil(total / 50));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white">Audit Logs</h1>
          <p className="text-xs font-semibold text-slate-500">Who did what, and when. Entries cannot be edited or deleted.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <select className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
            <option value="">All actions</option>
            {actions.map((a) => <option key={a} value={a}>{ACTION_TEXT[a] || a}</option>)}
          </select>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input className="pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold w-52" placeholder="Search person or ID..." value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          </div>
          <button className={btnGhost} onClick={load}><RefreshCw className="w-3.5 h-3.5" /></button>
        </div>
      </div>

      {error && <Notice msg={{ type: 'error', text: error }} />}

      <section className={`${card} p-4 overflow-x-auto`}>
        <table className="w-full text-xs min-w-[720px]">
          <thead>
            <tr className="text-left text-[10px] uppercase tracking-wider text-slate-400">
              <th className="font-black py-2 px-2">When</th>
              <th className="font-black py-2 px-2">Who</th>
              <th className="font-black py-2 px-2">What</th>
              <th className="font-black py-2 px-2">On</th>
              <th className="font-black py-2 px-2">Details</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((l) => (
              <React.Fragment key={l._id}>
                <tr className="border-t border-slate-100 dark:border-slate-800 align-top">
                  <td className="py-2 px-2 whitespace-nowrap font-semibold text-slate-500">{fmtDate(l.createdAt)}</td>
                  <td className="py-2 px-2"><div className="font-bold">{l.adminName}</div><div className="text-[10px] text-slate-400">{l.adminEmail}</div></td>
                  <td className="py-2 px-2 font-bold">{ACTION_TEXT[l.action] || l.action}</td>
                  <td className="py-2 px-2 font-semibold">{l.targetType}{l.targetId ? <span className="text-slate-400"> · {String(l.targetId).length > 12 ? String(l.targetId).slice(-10) : String(l.targetId)}</span> : ''}</td>
                  <td className="py-2 px-2">
                    <button className="text-blue-600 font-bold cursor-pointer hover:underline" onClick={() => setOpen(open === l._id ? null : l._id)}>{open === l._id ? 'Hide' : 'Show'}</button>
                  </td>
                </tr>
                {open === l._id && (
                  <tr><td colSpan={5} className="pb-3 px-2">
                    <pre className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 text-[11px] whitespace-pre-wrap break-all">{JSON.stringify(l.details, null, 2)}</pre>
                    <div className="text-[10px] text-slate-400 mt-1">IP {l.ip}</div>
                  </td></tr>
                )}
              </React.Fragment>
            ))}
            {!rows.length && <tr><td colSpan={5} className="py-6 text-center text-slate-400 font-semibold">No entries yet.</td></tr>}
          </tbody>
        </table>
        <div className="flex items-center justify-between mt-3 text-xs font-semibold text-slate-500">
          <span>{total} entries</span>
          <div className="flex gap-2 items-center">
            <button className={btnGhost} disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</button>
            <span>Page {page} / {pages}</span>
            <button className={btnGhost} disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        </div>
      </section>
    </div>
  );
}

/** Shown when someone opens a tab their role does not include. */
export function NoAccessView() {
  return (
    <div className={`${card} p-8 text-center flex flex-col items-center gap-2`}>
      <Lock className="w-8 h-8 text-slate-300" />
      <h2 className="text-sm font-black text-slate-900 dark:text-white">No access</h2>
      <p className="text-xs font-semibold text-slate-500">Your role does not include this section. Ask your manager if you need it.</p>
    </div>
  );
}
