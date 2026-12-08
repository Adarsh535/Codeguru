import React, { useEffect, useState } from 'react';
import { 
  Users, Shield, ShieldCheck, Key, Database, HardDrive, Download, 
  RefreshCw, Lock, Plus, CheckCircle2, AlertTriangle, Eye, Trash2, Clock 
} from 'lucide-react';
import { apiFetch } from '../models/apiClient';
import { useAuth } from '../context/AuthContext';

// Staff, roles and audit logs now live in AccessViews.jsx (Phase 2)

// ==========================================
// 3. SECURITY CENTER: 2-step login (authenticator app)
// ==========================================
const sec = async (method, path, body) => {
  const res = await apiFetch(`/admin/security/2fa${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.message || `Request failed (${res.status})`);
  return data;
};
const secInput = 'w-full p-2.5 rounded-xl border border-slate-200 text-xs font-semibold focus:outline-none focus:border-blue-500 bg-white';
const secBtn = 'px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-40';

function BackupCodesBox({ codes, onDone }) {
  const text = `Code Guru admin backup codes (each works once)\n\n${codes.join('\n')}\n`;
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'codeguru-backup-codes.txt'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-3">
      <div className="text-xs font-black text-amber-900 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> Save these backup codes now. They are shown only once.</div>
      <p className="text-[11px] text-amber-800">If your phone is lost, type one of these instead of the app code. Each code works one time.</p>
      <div className="grid grid-cols-2 gap-2 font-mono text-sm font-bold text-slate-900">
        {codes.map((c) => <div key={c} className="px-3 py-1.5 bg-white rounded-lg border border-amber-200 text-center">{c}</div>)}
      </div>
      <div className="flex flex-wrap gap-2">
        <button onClick={download} className={`${secBtn} bg-white border border-amber-300 text-amber-900`}><Download className="w-3.5 h-3.5" /> Download .txt</button>
        <button onClick={() => navigator.clipboard?.writeText(codes.join('\n'))} className={`${secBtn} bg-white border border-amber-300 text-amber-900`}>Copy</button>
        <button onClick={onDone} className={`${secBtn} bg-amber-600 text-white`}><CheckCircle2 className="w-3.5 h-3.5" /> I have saved them</button>
      </div>
    </div>
  );
}

function MyTwoFactor() {
  const [st, setSt] = useState(null);
  const [step, setStep] = useState('idle'); // idle | password | scan | codes | off | regen
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [setup, setSetup] = useState(null);
  const [codes, setCodes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = () => sec('GET', '').then((r) => setSt(r.data)).catch((e) => setMsg({ ok: false, text: e.message }));
  useEffect(() => { load(); }, []);
  const reset = (next = 'idle') => { setStep(next); setPassword(''); setCode(''); setMsg(null); };
  const run = async (fn) => {
    setBusy(true); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ ok: false, text: e.message }); }
    setBusy(false);
  };

  const begin = () => run(async () => {
    const r = await sec('POST', '/setup', { password });
    setSetup(r.data); setPassword(''); setStep('scan');
  });
  const enable = () => run(async () => {
    const r = await sec('POST', '/enable', { code });
    setCodes(r.data.backupCodes); setSetup(null); setCode(''); setStep('codes'); load();
  });
  const disable = () => run(async () => {
    const r = await sec('POST', '/disable', { password, code });
    reset(); setMsg({ ok: true, text: r.message }); load();
  });
  const regen = () => run(async () => {
    const r = await sec('POST', '/backup-codes', { code });
    setCodes(r.data.backupCodes); setCode(''); setStep('codes'); load();
  });

  return (
    <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2"><Key className="w-4 h-4 text-blue-600" /> My 2-step login</h2>
          <p className="text-[11px] font-semibold text-slate-500">After your password, the login also asks a 6-digit code from an app on your phone (Google Authenticator, Microsoft Authenticator or Authy). A stolen password alone cannot open your account.</p>
        </div>
        {st && (
          <span className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-black border ${st.enabled ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-600 border-slate-200'}`}>
            {st.enabled ? 'ON' : 'OFF'}
          </span>
        )}
      </div>

      {msg && <div className={`p-3 rounded-xl text-xs font-bold ${msg.ok ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'}`}>{msg.text}</div>}

      {step === 'codes' && codes && <BackupCodesBox codes={codes} onDone={() => { setCodes(null); reset(); }} />}

      {st && !st.enabled && step === 'idle' && (
        <button onClick={() => reset('password')} className={`${secBtn} bg-blue-600 hover:bg-blue-700 text-white`}><Lock className="w-4 h-4" /> Turn on 2-step login</button>
      )}

      {step === 'password' && (
        <div className="space-y-2 max-w-sm">
          <label htmlFor="sec-pw" className="text-xs font-bold text-slate-700">Your current password</label>
          <input id="sec-pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={secInput} onKeyDown={(e) => e.key === 'Enter' && password && begin()} />
          <div className="flex gap-2">
            <button onClick={begin} disabled={busy || !password} className={`${secBtn} bg-blue-600 text-white`}>Next</button>
            <button onClick={() => reset()} className={`${secBtn} bg-slate-100 text-slate-700`}>Cancel</button>
          </div>
        </div>
      )}

      {step === 'scan' && setup && (
        <div className="grid grid-cols-1 sm:grid-cols-[220px_1fr] gap-5 items-start">
          <img src={setup.qr} alt="QR code to add Code Guru to your authenticator app" className="w-[220px] h-[220px] rounded-2xl border border-slate-200" />
          <div className="space-y-3 text-xs">
            <ol className="list-decimal pl-4 space-y-1 text-slate-700 font-semibold">
              <li>Open the authenticator app on your phone and tap “+” / “Add account”.</li>
              <li>Scan this QR code. Can’t scan? Choose “Enter a setup key” and type the key below.</li>
              <li>Type the 6-digit code the app shows.</li>
            </ol>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 font-mono text-[12px] font-bold text-slate-800 break-all select-all">{setup.key}</div>
            <label htmlFor="sec-code" className="block font-bold text-slate-700">Code from the app</label>
            <input id="sec-code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456"
              className={`${secInput} max-w-[180px] text-base font-black tracking-[0.3em] text-center`} onKeyDown={(e) => e.key === 'Enter' && enable()} />
            <div className="flex gap-2">
              <button onClick={enable} disabled={busy || code.replace(/\s/g, '').length !== 6} className={`${secBtn} bg-emerald-600 text-white`}><ShieldCheck className="w-4 h-4" /> Turn on</button>
              <button onClick={() => { setSetup(null); reset(); }} className={`${secBtn} bg-slate-100 text-slate-700`}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {st?.enabled && step === 'idle' && (
        <div className="space-y-3">
          <div className="text-xs font-semibold text-slate-600">
            On since {st.enabledAt ? new Date(st.enabledAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'} ·{' '}
            <span className={st.backupCodesLeft <= 2 ? 'text-amber-700 font-bold' : ''}>{st.backupCodesLeft} backup code(s) left</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => reset('regen')} className={`${secBtn} bg-slate-100 hover:bg-slate-200 text-slate-800`}><RefreshCw className="w-3.5 h-3.5" /> New backup codes</button>
            <button onClick={() => reset('off')} className={`${secBtn} bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200`}>Turn off</button>
          </div>
        </div>
      )}

      {step === 'regen' && (
        <div className="space-y-2 max-w-sm">
          <label htmlFor="sec-regen" className="text-xs font-bold text-slate-700">Current code from the app</label>
          <input id="sec-regen" inputMode="numeric" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} className={`${secInput} text-center font-black tracking-[0.3em]`} />
          <p className="text-[10px] text-slate-500">Old backup codes stop working.</p>
          <div className="flex gap-2">
            <button onClick={regen} disabled={busy || !code} className={`${secBtn} bg-blue-600 text-white`}>Make new codes</button>
            <button onClick={() => reset()} className={`${secBtn} bg-slate-100 text-slate-700`}>Cancel</button>
          </div>
        </div>
      )}

      {step === 'off' && (
        <div className="space-y-2 max-w-sm">
          <label htmlFor="sec-off-pw" className="text-xs font-bold text-slate-700">Your password</label>
          <input id="sec-off-pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={secInput} />
          <label htmlFor="sec-off-code" className="text-xs font-bold text-slate-700">Code from the app (or a backup code)</label>
          <input id="sec-off-code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={11} className={`${secInput} text-center font-black tracking-[0.2em]`} />
          <div className="flex gap-2">
            <button onClick={disable} disabled={busy || !password || !code} className={`${secBtn} bg-rose-600 text-white`}>Turn off 2-step login</button>
            <button onClick={() => reset()} className={`${secBtn} bg-slate-100 text-slate-700`}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

function StaffTwoFactor() {
  const [rows, setRows] = useState(null);
  const [msg, setMsg] = useState(null);
  const load = () => sec('GET', '/staff').then((r) => setRows(r.data)).catch((e) => setMsg({ ok: false, text: e.message }));
  useEffect(() => { load(); }, []);
  const resetFor = async (s) => {
    if (!window.confirm(`Turn off 2-step login for ${s.name}? Use this only when they lost their phone and backup codes. They will be signed out.`)) return;
    try { const r = await sec('POST', `/staff/${s.id}/reset`); setMsg({ ok: true, text: r.message }); load(); } catch (e) { setMsg({ ok: false, text: e.message }); }
  };
  const on = rows ? rows.filter((r) => r.enabled && r.isActive).length : 0;
  const active = rows ? rows.filter((r) => r.isActive).length : 0;
  return (
    <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-3">
      <div>
        <h2 className="text-sm font-black text-slate-900 flex items-center gap-2"><Users className="w-4 h-4 text-blue-600" /> Staff 2-step login</h2>
        <p className="text-[11px] font-semibold text-slate-500">{rows ? `${on} of ${active} active staff have it on.` : 'Loading…'} Each person turns it on from their own Security Center.</p>
      </div>
      {msg && <div className={`p-3 rounded-xl text-xs font-bold ${msg.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{msg.text}</div>}
      {rows && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="text-left text-[11px] font-extrabold text-slate-500 border-b border-slate-200"><th className="py-2 pr-3">Name</th><th className="py-2 pr-3">Role</th><th className="py-2 pr-3">2-step</th><th className="py-2 pr-3">Last login</th><th className="py-2" /></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((s) => (
                <tr key={s.id} className={s.isActive ? '' : 'opacity-50'}>
                  <td className="py-2 pr-3"><div className="font-bold text-slate-900">{s.name}</div><div className="text-[10px] text-slate-500">{s.email}</div></td>
                  <td className="py-2 pr-3 text-slate-600">{s.role}{s.branchCode ? ` · ${s.branchCode}` : ''}</td>
                  <td className="py-2 pr-3">
                    {s.enabled
                      ? <span className="inline-flex items-center gap-1 text-emerald-700 font-black"><ShieldCheck className="w-3.5 h-3.5" /> On</span>
                      : <span className="text-slate-500 font-bold">Off</span>}
                  </td>
                  <td className="py-2 pr-3 text-slate-500">{s.lastLoginAt ? new Date(s.lastLoginAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '—'}</td>
                  <td className="py-2 text-right">{s.enabled && <button onClick={() => resetFor(s)} className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer">Reset</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function SecurityCenterView() {
  const { user } = useAuth();
  const isOwner = Boolean(user?.access?.isOwner);
  return (
    <div className="space-y-6 max-w-4xl">
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-1">
        <h1 className="text-xl font-black text-slate-900 flex items-center gap-2"><Shield className="w-5 h-5 text-blue-600" /> Security Center</h1>
        <p className="text-xs font-semibold text-slate-500">Protect your admin login with a second step.</p>
      </div>
      <MyTwoFactor />
      {isOwner && <StaffTwoFactor />}
      <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-100 flex items-center gap-3">
        <ShieldCheck className="w-6 h-6 text-emerald-600 shrink-0" />
        <div className="text-[11px] text-emerald-800 font-semibold">
          Always on: passwords stored as bcrypt hashes, 8-hour sessions that end when a password changes, account lock after 10 wrong tries, and login rate limits.
        </div>
      </div>
    </div>
  );
}

// ==========================================
// 4. DATABASE BACKUP (Master Admin only)
// ==========================================
export function DatabaseBackupView() {
  const { user } = useAuth();
  const isOwner = Boolean(user?.access?.isOwner);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');

  useEffect(() => {
    if (!isOwner) return;
    apiFetch('/admin/backup/summary')
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.success === false) throw new Error(json.message || `Request failed (${res.status})`);
        setSummary(json.data);
      })
      .catch((e) => setError(e.message));
  }, [isOwner]);

  const download = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    setDone('');
    try {
      const res = await apiFetch('/admin/backup/download');
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.message || `Backup failed (${res.status})`);
      }
      const blob = await res.blob();
      const name = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/)?.[1] || 'codeguru-backup.json';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setDone(`${name} · ${(blob.size / 1048576).toFixed(1)} MB`);
    } catch (e) {
      setError(e.message || 'Backup failed');
    } finally {
      setBusy(false);
    }
  };

  if (!isOwner) {
    return (
      <div className="max-w-4xl p-10 bg-white rounded-3xl border border-slate-200 text-center text-xs font-bold text-slate-500">
        Only the Master Admin can take a database backup.
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-5">
        <div>
          <h1 className="text-xl font-black text-slate-900 flex items-center gap-2"><Database className="w-5 h-5 text-blue-600" /> Database backup</h1>
          <p className="text-xs font-semibold text-slate-500">Download every record (students, admissions, fees, attendance, leads, staff…) as one JSON file.</p>
        </div>

        {error && <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> {error}</div>}

        {summary ? (
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200"><div className="text-[11px] font-bold text-slate-500">Database</div><div className="font-black text-slate-900 mt-0.5 break-all">{summary.database}</div></div>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200"><div className="text-[11px] font-bold text-slate-500">Records</div><div className="font-black text-slate-900 mt-0.5">{summary.totalDocuments.toLocaleString('en-IN')} in {summary.collections.length} collections</div></div>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200"><div className="text-[11px] font-bold text-slate-500">Data size</div><div className="font-black text-slate-900 mt-0.5">{summary.dataSizeMb != null ? `${summary.dataSizeMb} MB` : '—'}</div></div>
          </div>
        ) : !error && <div className="text-xs font-semibold text-slate-400">Reading the database…</div>}

        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold flex items-start gap-2">
          <Lock className="w-4 h-4 shrink-0 mt-0.5" />
          <span>The file has students' and staff's personal details. Keep it in a safe place and do not share it. Passwords, OTPs, 2FA secrets and photo/selfie images are left out. Each download is written to the audit log.</span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button onClick={download} disabled={busy}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
            {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} {busy ? 'Preparing backup…' : 'Download backup (JSON)'}
          </button>
          {done && <span className="text-xs font-bold text-emerald-700 flex items-center gap-1"><CheckCircle2 className="w-4 h-4" /> Downloaded {done}</span>}
        </div>
      </div>

      {summary && (
        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs">
          <h3 className="text-sm font-black text-slate-900 mb-3">What is inside</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            {summary.collections.map((c) => (
              <div key={c.name} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2">
                <span className="font-bold text-slate-700 truncate" title={c.stripped.length ? `Without: ${c.stripped.join(', ')}` : ''}>{c.name}{c.stripped.length ? ' *' : ''}</span>
                <span className="font-black text-slate-900">{c.count.toLocaleString('en-IN')}</span>
              </div>
            ))}
          </div>
          <p className="text-[10px] text-slate-400 mt-2">* some private fields removed</p>
        </div>
      )}
    </div>
  );
}
