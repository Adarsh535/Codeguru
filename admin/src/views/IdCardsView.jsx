/**
 * ============================================================================
 * VIEW: ID CARDS (IdCardsView.jsx)
 * ============================================================================
 * Every staff member applies for their own ID card (details + photo) → the
 * Master Admin approves (card number, valid till) or rejects with a reason.
 * Only an approved card is shown to the staff member, with Download / Print.
 * The Master Admin also manages student ID cards (search, preview, print)
 * from the approved admission — no separate "apply" step for students.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Contact2, UserCheck, Ban, Check, Search, Download, Printer, Upload,
  Clock, AlertTriangle, XCircle, ShieldAlert, Users, GraduationCap, X
} from 'lucide-react';
import { idCardModel } from '../models/idCardModel';
import { useAuth } from '../context/AuthContext';
import { realtimeAdminService } from '../services/realtimeAdminService';
import { shrinkPhoto } from '../utils/shrinkPhoto';
import { drawIdCard, downloadCanvas, printIdCard, fmtDate } from '../utils/idCardDocs';

const inputCls = 'mt-1 w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:border-blue-500';
const btnPrimary = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer';
const btnGhost = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer disabled:opacity-50';
const btnDanger = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer';
const btnOk = 'flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer';
const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs';
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const STATUS_STYLES = {
  pending: 'bg-amber-50 text-amber-700',
  approved: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-rose-50 text-rose-700',
  revoked: 'bg-slate-100 text-slate-600'
};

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
      <div className={`${card} w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} max-h-[90vh] overflow-y-auto p-5`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 mb-4">
          <h3 className="text-sm font-black text-slate-900 dark:text-white shrink-0">{title}</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

// ---------------------------------------------------------------------------
// Card preview (canvas) — front + back, Download PNG / Print
// ---------------------------------------------------------------------------
function CardPreview({ card: c, branch, siteUrl, photoUrl, title, onClose }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(true);
  const [canvas, setCanvas] = useState(null);
  useEffect(() => {
    let dead = false;
    setBusy(true);
    drawIdCard({ card: c, branch, photoUrl, origin: siteUrl || window.location.origin }).then((cv) => {
      if (dead) return;
      setCanvas(cv);
      setBusy(false);
      const ctx = ref.current;
      if (ctx) {
        ctx.innerHTML = '';
        cv.style.width = '100%';
        cv.style.borderRadius = '10px';
        ctx.appendChild(cv);
      }
    });
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Modal title={title} onClose={onClose} wide>
      <div className="space-y-3">
        {busy && <div className="text-xs font-bold text-slate-500 py-10 text-center">Drawing card…</div>}
        <div ref={ref} className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800" />
        <div className="flex items-center gap-2 justify-end">
          <button className={btnGhost} disabled={!canvas} onClick={() => canvas && downloadCanvas(canvas, `${c.studentId || 'id-card'}.png`)}>
            <Download className="w-3.5 h-3.5" /> Download PNG
          </button>
          <button className={btnPrimary} disabled={!canvas} onClick={() => canvas && printIdCard(canvas, c.name || 'ID card')}>
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// STAFF: My ID Card (apply / status / view)
// ---------------------------------------------------------------------------
function MyCardPanel() {
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [editing, setEditing] = useState(false);
  const [preview, setPreview] = useState(false);
  const [myPhotoUrl, setMyPhotoUrl] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await idCardModel.mine();
      setState(res.data);
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => realtimeAdminService.subscribe('idcards_updated', () => load()), [load]);
  useEffect(() => {
    let dead = false;
    if (state?.card?.status === 'approved') {
      idCardModel.myPhoto().then((u) => { if (!dead) setMyPhotoUrl(u || ''); });
    }
    return () => { dead = true; };
  }, [state?.card?.status]);

  if (loading) return <div className="p-6 text-xs font-bold text-slate-500">Loading your ID card…</div>;
  const c = state?.card;
  const showForm = !c || editing || ['rejected', 'revoked'].includes(c.status);

  return (
    <div className="space-y-4">
      {msg && <Notice msg={msg} />}

      {c?.status === 'pending' && !editing && (
        <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50 flex items-start gap-3">
          <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <div className="text-xs font-black text-amber-800">Waiting for approval</div>
            <div className="text-[11px] font-semibold text-amber-700 mt-0.5">Your request was sent on {fmtDate(c.requestedAt)}. The Master Admin will check and approve it.</div>
          </div>
          <button className={btnGhost} onClick={() => setEditing(true)}>Edit request</button>
        </div>
      )}

      {c?.status === 'rejected' && !editing && (
        <div className="p-4 rounded-2xl border border-rose-200 bg-rose-50 flex items-start gap-3">
          <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <div className="text-xs font-black text-rose-800">Request rejected</div>
            <div className="text-[11px] font-semibold text-rose-700 mt-0.5">{c.rejectReason || 'No reason given.'}</div>
          </div>
          <button className={btnPrimary} onClick={() => setEditing(true)}>Apply again</button>
        </div>
      )}

      {c?.status === 'revoked' && !editing && (
        <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-slate-500 shrink-0 mt-0.5" />
          <div className="flex-1">
            <div className="text-xs font-black text-slate-700">Card revoked</div>
            <div className="text-[11px] font-semibold text-slate-600 mt-0.5">{c.rejectReason || 'Your ID card was revoked.'}</div>
          </div>
          <button className={btnPrimary} onClick={() => setEditing(true)}>Apply again</button>
        </div>
      )}

      {c?.status === 'approved' && (
        <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50 flex items-center gap-3 flex-wrap">
          <Check className="w-5 h-5 text-emerald-600 shrink-0" />
          <div className="flex-1 min-w-[180px]">
            <div className="text-xs font-black text-emerald-800">Card approved — {c.cardNo}</div>
            <div className="text-[11px] font-semibold text-emerald-700 mt-0.5">Valid till {fmtDate(c.validTill)}</div>
          </div>
          <button className={btnPrimary} onClick={() => setPreview(true)}><Contact2 className="w-3.5 h-3.5" /> View / Print card</button>
        </div>
      )}

      {showForm && (
        <ApplyForm
          initial={c}
          defaults={state?.defaults}
          onCancel={c ? () => setEditing(false) : null}
          onDone={(m) => { setMsg({ type: 'ok', text: m }); setEditing(false); load(); }}
          onError={(m) => setMsg({ type: 'error', text: m })}
        />
      )}

      {preview && c?.status === 'approved' && (
        <CardPreview
          title="My ID card"
          card={{ ...c, kind: 'staff', studentId: c.cardNo, courseName: c.designation }}
          branch={state.branch}
          siteUrl={state.siteUrl}
          photoUrl={myPhotoUrl}
          onClose={() => setPreview(false)}
        />
      )}
    </div>
  );
}

function ApplyForm({ initial, defaults, onCancel, onDone, onError }) {
  const [name, setName] = useState(initial?.name || defaults?.name || '');
  const [designation, setDesignation] = useState(initial?.designation || defaults?.designation || '');
  const [phone, setPhone] = useState(initial?.phone || defaults?.phone || '');
  const [bloodGroup, setBloodGroup] = useState(initial?.bloodGroup || '');
  const [emergencyContact, setEmergencyContact] = useState(initial?.emergencyContact || '');
  const [address, setAddress] = useState(initial?.address || '');
  const [photoData, setPhotoData] = useState('');
  const [photoPreview, setPhotoPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const fileRef = useRef(null);

  const pickPhoto = async (file) => {
    setErr('');
    try {
      const data = await shrinkPhoto(file, { maxSide: 640, maxBytes: 55 * 1024 });
      setPhotoData(data);
      setPhotoPreview(data);
    } catch (e) {
      setErr(e.message);
    }
  };

  const save = async () => {
    setErr('');
    if (name.trim().length < 2) return setErr('Enter your full name.');
    if (designation.trim().length < 2) return setErr('Enter your designation.');
    if (!/^[6-9]\d{9}$/.test(phone)) return setErr('Enter a valid 10-digit mobile number.');
    if (!bloodGroup) return setErr('Choose your blood group.');
    if (!initial?.hasPhoto && !photoData) return setErr('Add a clear passport-size photo.');
    setBusy(true);
    try {
      const body = { name: name.trim(), designation: designation.trim(), phone, bloodGroup, emergencyContact: emergencyContact.trim(), address: address.trim() };
      if (photoData) body.photo = photoData;
      const res = await idCardModel.apply(body);
      onDone(res.message || 'Request sent.');
    } catch (e) {
      onError ? onError(e.message) : setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`${card} p-4 space-y-3`}>
      <div className="text-xs font-black text-slate-700 dark:text-slate-200">{initial ? 'Edit your ID card request' : 'Apply for your ID card'}</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Full name (as it should print)"><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></Field>
        <Field label="Designation"><input value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="e.g. Counsellor, Trainer" className={inputCls} /></Field>
        <Field label="Mobile number"><input value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^0-9]/g, '').slice(0, 10))} inputMode="numeric" className={inputCls} /></Field>
        <Field label="Blood group">
          <select value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value)} className={inputCls}>
            <option value="">Choose…</option>
            {BLOOD_GROUPS.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </Field>
        <Field label="Emergency contact" hint="Name & number — printed on the back"><input value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} className={inputCls} /></Field>
        <Field label="Address (optional)"><input value={address} onChange={(e) => setAddress(e.target.value)} className={inputCls} /></Field>
      </div>
      <Field label="Photo (passport size, clear face photo)">
        <div className="mt-1 flex items-center gap-3">
          {(photoPreview) && <img src={photoPreview} alt="" className="w-16 h-20 object-cover rounded-lg border border-slate-200" />}
          {!photoPreview && initial?.hasPhoto && <div className="w-16 h-20 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center text-[9px] font-bold text-slate-400 text-center px-1">Photo on file</div>}
          <button type="button" className={btnGhost} onClick={() => fileRef.current?.click()}><Upload className="w-3.5 h-3.5" /> {initial?.hasPhoto ? 'Replace photo' : 'Choose photo'}</button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && pickPhoto(e.target.files[0])} />
        </div>
      </Field>
      {err && <div className="text-[11px] font-bold text-rose-600">{err}</div>}
      <div className="flex items-center gap-2">
        <button className={btnPrimary} disabled={busy} onClick={save}>{busy ? 'Sending…' : 'Send request'}</button>
        {onCancel && <button className={btnGhost} onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// OWNER: Requests (pending)
// ---------------------------------------------------------------------------
function RequestsPanel({ onChanged }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [approveFor, setApproveFor] = useState(null);
  const [rejectFor, setRejectFor] = useState(null);
  const [photoUrls, setPhotoUrls] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await idCardModel.list({ status: 'pending' });
      setRows(res.data || []);
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => realtimeAdminService.subscribe('idcards_updated', () => load()), [load]);

  useEffect(() => {
    rows.forEach((r) => {
      if (r.hasPhoto && !photoUrls[r.id]) {
        idCardModel.photo(r.id).then((u) => u && setPhotoUrls((p) => ({ ...p, [r.id]: u })));
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  if (loading) return <div className="p-6 text-xs font-bold text-slate-500">Loading requests…</div>;

  return (
    <div className="space-y-3">
      {msg && <Notice msg={msg} />}
      {rows.length === 0 && <div className="p-8 text-center text-xs font-bold text-slate-400">No pending requests.</div>}
      {rows.map((r) => (
        <div key={r.id} className={`${card} p-3 flex items-center gap-3`}>
          {photoUrls[r.id]
            ? <img src={photoUrls[r.id]} alt="" className="w-12 h-14 object-cover rounded-lg border border-slate-200" />
            : <div className="w-12 h-14 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 text-[9px] font-bold">No photo</div>}
          <div className="flex-1 min-w-0">
            <div className="text-xs font-black text-slate-800 dark:text-slate-100 truncate">{r.name}</div>
            <div className="text-[11px] font-semibold text-slate-500 truncate">{r.designation} · {r.phone}{r.bloodGroup ? ` · ${r.bloodGroup}` : ''}</div>
            <div className="text-[10px] font-semibold text-slate-400">Requested {fmtDate(r.requestedAt)}</div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button className={btnOk} onClick={() => setApproveFor(r)}><Check className="w-3.5 h-3.5" /> Approve</button>
            <button className={btnDanger} onClick={() => setRejectFor(r)}><Ban className="w-3.5 h-3.5" /> Reject</button>
          </div>
        </div>
      ))}

      {approveFor && (
        <ApproveModal
          req={approveFor}
          onClose={() => setApproveFor(null)}
          onDone={(m) => { setApproveFor(null); setMsg({ type: 'ok', text: m }); load(); onChanged?.(); }}
        />
      )}
      {rejectFor && (
        <ReasonModal
          title={`Reject ${rejectFor.name}'s request`}
          actionLabel="Reject"
          onClose={() => setRejectFor(null)}
          onSubmit={async (reason) => {
            const res = await idCardModel.reject(rejectFor.id, reason);
            setRejectFor(null);
            setMsg({ type: 'ok', text: res.message || 'Rejected.' });
            load(); onChanged?.();
          }}
        />
      )}
    </div>
  );
}

function ApproveModal({ req, onClose, onDone }) {
  const addMonths = (d, m) => { const x = new Date(d); x.setMonth(x.getMonth() + m); return x; };
  const [validTill, setValidTill] = useState(addMonths(new Date(), 12).toISOString().slice(0, 10));
  const [designation, setDesignation] = useState(req.designation || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async () => {
    setBusy(true); setErr('');
    try {
      const res = await idCardModel.approve(req.id, { validTill, designation: designation.trim() });
      onDone(res.message || 'Approved.');
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={`Approve ${req.name}'s ID card`} onClose={onClose}>
      <div className="space-y-3">
        <Field label="Designation (prints on the card)"><input value={designation} onChange={(e) => setDesignation(e.target.value)} className={inputCls} /></Field>
        <Field label="Valid till" hint="Up to 5 years"><input type="date" value={validTill} onChange={(e) => setValidTill(e.target.value)} className={inputCls} /></Field>
        {err && <div className="text-[11px] font-bold text-rose-600">{err}</div>}
        <div className="flex items-center gap-2 justify-end">
          <button className={btnGhost} onClick={onClose}>Cancel</button>
          <button className={btnOk} disabled={busy} onClick={submit}>{busy ? 'Approving…' : 'Approve'}</button>
        </div>
      </div>
    </Modal>
  );
}

function ReasonModal({ title, actionLabel, onClose, onSubmit }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async () => {
    if (reason.trim().length < 3) return setErr('Write the reason — the staff member will see it.');
    setBusy(true); setErr('');
    try {
      await onSubmit(reason.trim());
    } catch (e) {
      setErr(e.message);
      setBusy(false);
    }
  };
  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-3">
        <Field label="Reason"><textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className={inputCls} /></Field>
        {err && <div className="text-[11px] font-bold text-rose-600">{err}</div>}
        <div className="flex items-center gap-2 justify-end">
          <button className={btnGhost} onClick={onClose}>Cancel</button>
          <button className={btnDanger} disabled={busy} onClick={submit}>{busy ? 'Saving…' : actionLabel}</button>
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// OWNER: Staff cards (approved / rejected / revoked)
// ---------------------------------------------------------------------------
function StaffCardsPanel() {
  const [status, setStatus] = useState('approved');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  const [counts, setCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [revokeFor, setRevokeFor] = useState(null);
  const [viewId, setViewId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await idCardModel.list({ status, q });
      setRows(res.data || []);
      setCounts(res.counts || {});
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, [status, q]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => realtimeAdminService.subscribe('idcards_updated', () => load()), [load]);

  return (
    <div className="space-y-3">
      {msg && <Notice msg={msg} />}
      <div className="flex items-center gap-2 flex-wrap">
        {['approved', 'rejected', 'revoked'].map((s) => (
          <button key={s} onClick={() => setStatus(s)} className={`px-3 py-1.5 rounded-lg text-[11px] font-black capitalize ${status === s ? STATUS_STYLES[s] : 'bg-slate-100 text-slate-500'}`}>
            {s} {counts[s] ? `(${counts[s]})` : ''}
          </button>
        ))}
        <div className="relative ml-auto">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, card no, phone…" className="pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold w-56" />
        </div>
      </div>

      {loading && <div className="p-6 text-xs font-bold text-slate-500">Loading…</div>}
      {!loading && rows.length === 0 && <div className="p-8 text-center text-xs font-bold text-slate-400">No {status} cards.</div>}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {rows.map((c) => (
          <div key={c.id} className={`${card} p-3 space-y-1.5`}>
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-black text-slate-800 dark:text-slate-100 truncate">{c.name}</div>
              <span className={`px-2 py-0.5 rounded-md text-[10px] font-black capitalize ${STATUS_STYLES[c.status]}`}>{c.status}</span>
            </div>
            <div className="text-[11px] font-semibold text-slate-500">{c.designation} · {c.phone}</div>
            {c.cardNo && <div className="text-[11px] font-bold text-blue-700">{c.cardNo}</div>}
            {c.status === 'approved' && <div className="text-[10px] font-semibold text-slate-400">Valid till {fmtDate(c.validTill)}</div>}
            {c.rejectReason && <div className="text-[10px] font-semibold text-rose-500 truncate" title={c.rejectReason}>Reason: {c.rejectReason}</div>}
            <div className="flex items-center gap-2 pt-1">
              {c.status === 'approved' && <button className={btnGhost} onClick={() => setViewId(c.id)}><Contact2 className="w-3.5 h-3.5" /> View / Print</button>}
              {c.status === 'approved' && <button className={btnDanger} onClick={() => setRevokeFor(c)}><Ban className="w-3.5 h-3.5" /> Revoke</button>}
            </div>
          </div>
        ))}
      </div>

      {revokeFor && (
        <ReasonModal
          title={`Revoke ${revokeFor.name}'s card`}
          actionLabel="Revoke"
          onClose={() => setRevokeFor(null)}
          onSubmit={async (reason) => {
            const res = await idCardModel.revoke(revokeFor.id, reason);
            setRevokeFor(null);
            setMsg({ type: 'ok', text: res.message || 'Revoked.' });
            load();
          }}
        />
      )}
      {viewId && <StaffCardViewer id={viewId} onClose={() => setViewId(null)} />}
    </div>
  );
}

function StaffCardViewer({ id, onClose }) {
  const [data, setData] = useState(null);
  const [photoUrl, setPhotoUrl] = useState('');
  useEffect(() => {
    idCardModel.get(id).then((res) => setData(res.data));
    idCardModel.photo(id).then((u) => setPhotoUrl(u || ''));
  }, [id]);
  if (!data) return null;
  return (
    <CardPreview
      title={`${data.card.name}'s ID card`}
      card={{ ...data.card, kind: 'staff', studentId: data.card.cardNo, courseName: data.card.designation }}
      branch={data.branch}
      siteUrl={data.siteUrl}
      photoUrl={photoUrl}
      onClose={onClose}
    />
  );
}

// ---------------------------------------------------------------------------
// OWNER: Not applied
// ---------------------------------------------------------------------------
function NotAppliedPanel() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    idCardModel.list({}).then((res) => setRows(res.notApplied || [])).finally(() => setLoading(false));
  }, []);
  if (loading) return <div className="p-6 text-xs font-bold text-slate-500">Loading…</div>;
  if (!rows.length) return <div className="p-8 text-center text-xs font-bold text-slate-400">Every active staff member has applied.</div>;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {rows.map((a) => (
        <div key={a.id} className={`${card} p-3`}>
          <div className="text-xs font-black text-slate-800 dark:text-slate-100 truncate">{a.name}</div>
          <div className="text-[11px] font-semibold text-slate-500 truncate">{a.email}{a.branchCode ? ` · ${a.branchCode}` : ''}</div>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// OWNER (or students:view): Student cards
// ---------------------------------------------------------------------------
function StudentCardsPanel() {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [viewId, setViewId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await idCardModel.students(q);
      setRows(res.data || []);
    } catch (e) {
      setMsg({ type: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  }, [q]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  return (
    <div className="space-y-3">
      {msg && <Notice msg={msg} />}
      <div className="relative">
        <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search student name, ID, phone, course…" className="pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold w-full sm:w-80" />
      </div>
      {loading && <div className="p-6 text-xs font-bold text-slate-500">Loading…</div>}
      {!loading && rows.length === 0 && <div className="p-8 text-center text-xs font-bold text-slate-400">No students found.</div>}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {rows.map((s) => (
          <div key={s.id} className={`${card} p-3 space-y-1`}>
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-black text-slate-800 dark:text-slate-100 truncate">{s.name}</div>
              {!s.active && <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-slate-100 text-slate-500">Inactive</span>}
            </div>
            <div className="text-[11px] font-bold text-blue-700">{s.studentId}</div>
            <div className="text-[11px] font-semibold text-slate-500 truncate">{s.courseName} · {s.phone}</div>
            {!s.hasPhoto && <div className="text-[10px] font-semibold text-amber-600">No photo yet</div>}
            <div className="pt-1">
              <button className={btnGhost} onClick={() => setViewId(s.id)}><GraduationCap className="w-3.5 h-3.5" /> View / Print</button>
            </div>
          </div>
        ))}
      </div>
      {viewId && <StudentCardViewer id={viewId} onClose={() => setViewId(null)} />}
    </div>
  );
}

function StudentCardViewer({ id, onClose }) {
  const [data, setData] = useState(null);
  const [photoUrl, setPhotoUrl] = useState('');
  useEffect(() => {
    idCardModel.studentCard(id).then((res) => setData(res.data));
    idCardModel.studentPhoto(id).then((u) => setPhotoUrl(u || ''));
  }, [id]);
  if (!data) return null;
  return (
    <CardPreview
      title={`${data.card.name}'s ID card`}
      card={{ ...data.card, kind: 'student' }}
      branch={data.branch}
      siteUrl={data.siteUrl}
      photoUrl={photoUrl}
      onClose={onClose}
    />
  );
}

// ---------------------------------------------------------------------------
// ROOT
// ---------------------------------------------------------------------------
export default function IdCardsView() {
  const { user, can } = useAuth();
  const isOwner = Boolean(user?.access?.isOwner);
  const seesStudents = isOwner || can('students', 'view');
  const tabs = isOwner
    ? [
        { id: 'mine', label: 'My Card', icon: Contact2 },
        { id: 'requests', label: 'Requests', icon: UserCheck },
        { id: 'staff', label: 'Staff cards', icon: Users },
        { id: 'notapplied', label: 'Not applied', icon: AlertTriangle },
        { id: 'students', label: 'Student cards', icon: GraduationCap }
      ]
    : (seesStudents ? [{ id: 'mine', label: 'My ID Card', icon: Contact2 }, { id: 'students', label: 'Student cards', icon: GraduationCap }] : []);
  const [tab, setTab] = useState('mine');

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2"><Contact2 className="w-5 h-5 text-blue-600" /> ID Cards</h1>
          <p className="text-xs font-semibold text-slate-500">{isOwner ? 'Approve staff ID card requests, and print staff & student cards.' : 'Apply for your staff ID card.'}</p>
        </div>
        {tabs.length > 0 && (
          <div className="flex items-center gap-1 flex-wrap bg-slate-100 dark:bg-slate-800 rounded-xl p-1">
            {tabs.map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-black cursor-pointer ${tab === t.id ? 'bg-white dark:bg-slate-900 text-blue-700 shadow' : 'text-slate-500'}`}>
                <t.icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {tab === 'mine' && <MyCardPanel />}
      {tab === 'requests' && isOwner && <RequestsPanel />}
      {tab === 'staff' && isOwner && <StaffCardsPanel />}
      {tab === 'notapplied' && isOwner && <NotAppliedPanel />}
      {tab === 'students' && seesStudents && <StudentCardsPanel />}
    </div>
  );
}
