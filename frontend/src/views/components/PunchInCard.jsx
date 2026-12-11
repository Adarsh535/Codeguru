'use client';

/**
 * STUDENT SELF PUNCH-IN (My Batch page)
 * Today's classes → Punch In: location (must be inside the branch radius)
 * + selfie → sent to the teacher's audit queue. Punch Out needs location only.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapPin, Camera, CheckCircle2, Clock, AlertTriangle, LogOut, RefreshCw, X } from 'lucide-react';
import { apiFetch } from '../../models/apiClient';

const DEVICE_KEY = 'cg_device_id';
const MAX_SELFIE_BYTES = 60 * 1024;

const deviceId = () => {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id || !/^[A-Za-z0-9-]{8,64}$/.test(id)) {
      id = (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`);
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return '';
  }
};

const distanceMetres = (lat1, lng1, lat2, lng2) => {
  const R = 6371000;
  const rad = (x) => (x * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
};

const getPosition = () => new Promise((resolve, reject) => {
  if (!navigator.geolocation) { reject(new Error('This phone/browser cannot share location.')); return; }
  navigator.geolocation.getCurrentPosition(
    (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
    (e) => reject(new Error(e.code === 1
      ? 'Location permission is blocked. Allow location for this site in your browser settings, then try again.'
      : 'Could not get your location. Turn on GPS / precise location and try again.')),
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
  );
});

/** Draw a video frame or image into a small JPEG data URL under MAX_SELFIE_BYTES */
const toSmallJpeg = (source, w, h) => {
  const scale = Math.min(1, 360 / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
  let q = 0.75;
  let url = canvas.toDataURL('image/jpeg', q);
  while (url.length * 0.75 > MAX_SELFIE_BYTES && q > 0.3) {
    q -= 0.1;
    url = canvas.toDataURL('image/jpeg', q);
  }
  return url;
};

const post = async (path, body) => {
  const res = await apiFetch(path, { method: 'POST', body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.message || 'Something went wrong. Please try again.');
  return data;
};

const AUDIT_TEXT = {
  pending: { text: 'Waiting for teacher check', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  query: { text: 'Teacher has a question', cls: 'bg-orange-50 text-orange-700 border-orange-200' },
  approved: { text: 'Approved', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { text: 'Rejected', cls: 'bg-rose-50 text-rose-700 border-rose-200' }
};
const timeOf = (d) => (d ? new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '');

// ---------------------------------------------------------------------------
// Punch-in flow (location → selfie → send)
// ---------------------------------------------------------------------------
function PunchFlow({ batch, onClose, onDone }) {
  const [step, setStep] = useState('locating'); // locating | far | camera | preview | sending
  const [pos, setPos] = useState(null);
  const [err, setErr] = useState('');
  const [selfie, setSelfie] = useState('');
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileRef = useRef(null);
  const branch = batch.branch;

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const startCamera = useCallback(async () => {
    setErr('');
    setStep('camera');
    if (!navigator.mediaDevices?.getUserMedia) return; // file input fallback is shown
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 } }, audio: false });
      if (streamRef.current && streamRef.current !== stream) stopCamera(); // an earlier request may still hold the camera
      streamRef.current = stream;
      setCamTick((n) => n + 1);
    } catch {
      setErr('Camera permission is blocked. Allow the camera, or tap "Use phone camera" below.');
    }
  }, []);

  const locate = useCallback(async () => {
    setErr('');
    setStep('locating');
    try {
      const p = await getPosition();
      const d = distanceMetres(p.lat, p.lng, branch.lat, branch.lng);
      setPos({ ...p, distanceM: d });
      if (d - Math.min(p.accuracy, 50) > branch.radiusM || p.accuracy > 150) setStep('far');
      else startCamera();
    } catch (e) {
      setErr(e.message);
      setStep('far');
    }
  }, [branch, startCamera]);

  useEffect(() => { locate(); return stopCamera; }, [locate]);
  // attach the camera once the <video> is on screen
  const [camTick, setCamTick] = useState(0);
  useEffect(() => {
    if (step === 'camera' && videoRef.current && streamRef.current && videoRef.current.srcObject !== streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [step, camTick]);

  const capture = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) { setErr('Camera is not ready yet.'); return; }
    setSelfie(toSmallJpeg(v, v.videoWidth, v.videoHeight));
    stopCamera();
    setStep('preview');
  };

  const fromFile = (file) => {
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      setSelfie(toSmallJpeg(img, img.naturalWidth, img.naturalHeight));
      URL.revokeObjectURL(img.src);
      stopCamera();
      setStep('preview');
    };
    img.onerror = () => setErr('Could not read that photo. Please try again.');
    img.src = URL.createObjectURL(file);
  };

  const send = async () => {
    setErr('');
    setStep('sending');
    try {
      // fresh location at the moment of sending
      const p = await getPosition().catch(() => pos);
      const r = await post('/attendance/me/punch-in', {
        batchId: batch.batchId, lat: p.lat, lng: p.lng, accuracy: p.accuracy, selfie, deviceId: deviceId()
      });
      onDone(r.message);
    } catch (e) {
      setErr(e.message);
      setStep('preview');
    }
  };

  const close = () => { stopCamera(); onClose(); };

  // portal: the page wrapper is animated (own stacking context) and would sit under the site header
  return createPortal((
    <div className="fixed inset-0 z-[200] bg-slate-900/60 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true">
      <div className="bg-white w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm font-bold text-slate-900">Punch In · {batch.name}</div>
            <div className="text-[11px] text-slate-500">{branch.title} · class {batch.startTime}–{batch.endTime}</div>
          </div>
          <button onClick={close} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer" aria-label="Close"><X className="w-4 h-4" /></button>
        </div>

        {/* step 1: location */}
        <div className={`flex items-center gap-2 p-3 rounded-2xl border text-xs ${pos && step !== 'far' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : step === 'far' ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
          <MapPin className="w-4 h-4 shrink-0" />
          {step === 'locating' && <span>Checking your location…</span>}
          {pos && step !== 'locating' && (
            <span>
              {step === 'far'
                ? pos.accuracy > 150 ? `GPS is weak (±${Math.round(pos.accuracy)} m).` : `You are ${pos.distanceM} m from the institute (allowed ${branch.radiusM} m).`
                : `Inside the institute · ${pos.distanceM} m (±${Math.round(pos.accuracy)} m)`}
            </span>
          )}
          {!pos && step === 'far' && <span>Location not available.</span>}
        </div>

        {step === 'far' && (
          <button onClick={locate} className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer">
            <RefreshCw className="w-3.5 h-3.5" /> Check location again
          </button>
        )}

        {/* step 2: selfie */}
        {step === 'camera' && (
          <div className="space-y-3">
            <div className="relative rounded-2xl overflow-hidden bg-slate-900 aspect-[3/4]">
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover -scale-x-100" />
              <div className="absolute inset-x-0 bottom-2 text-center text-[11px] text-white/80">Keep your face in the frame</div>
            </div>
            <button onClick={capture} className="w-full py-3 rounded-xl bg-gradient-to-b from-orange-400 to-orange-600 hover:from-orange-400 hover:to-orange-500 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-[0_10px_24px_-8px_rgba(249,115,22,0.55)] cursor-pointer">
              <Camera className="w-4 h-4" /> Take selfie
            </button>
            <button onClick={() => fileRef.current?.click()} className="w-full py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer">
              Use phone camera
            </button>
            <input ref={fileRef} type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => fromFile(e.target.files?.[0])} />
          </div>
        )}

        {(step === 'preview' || step === 'sending') && selfie && (
          <div className="space-y-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={selfie} alt="Your selfie" className="w-40 h-52 object-cover rounded-2xl mx-auto border border-slate-200" />
            <button onClick={send} disabled={step === 'sending'} className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer">
              <CheckCircle2 className="w-4 h-4" /> {step === 'sending' ? 'Punching in…' : 'Punch In'}
            </button>
            <button onClick={() => { setSelfie(''); startCamera(); }} disabled={step === 'sending'} className="w-full py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold cursor-pointer">
              Retake selfie
            </button>
          </div>
        )}

        {err && <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">{err}</div>}
        <p className="text-[10px] text-slate-400 leading-relaxed">
          Your location and selfie are only used to check attendance. Your teacher checks every punch-in before it counts.
        </p>
      </div>
    </div>
  ), document.body);
}

// ---------------------------------------------------------------------------
// Card shown on My Batch
// ---------------------------------------------------------------------------
export default function PunchInCard() {
  const [data, setData] = useState(null);
  const [flow, setFlow] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/attendance/me/punch');
      const j = await res.json().catch(() => ({}));
      if (res.ok && j.success) setData(j.data);
    } catch {
      /* card stays hidden */
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const punchOut = async (b) => {
    setBusy(String(b.batchId));
    setMsg(null);
    try {
      const p = await getPosition();
      const r = await post('/attendance/me/punch-out', { batchId: b.batchId, lat: p.lat, lng: p.lng, accuracy: p.accuracy, deviceId: deviceId() });
      setMsg({ ok: true, text: r.message });
      load();
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy('');
    }
  };

  const today = (data?.batches || []).filter((b) => b.classToday);
  if (!data || !today.length) return null;

  return (
    <div className="bg-white p-5 rounded-[22px] border border-slate-200/80 shadow-[0_18px_40px_-20px_rgba(15,23,42,0.25)] space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-slate-900 font-heading">Today's Attendance</h3>
          <p className="text-[11px] text-slate-500">Punch in from inside the institute with a selfie.</p>
        </div>
        <button onClick={load} className="p-2 rounded-xl border border-slate-200 text-slate-500 cursor-pointer" aria-label="Refresh"><RefreshCw className="w-4 h-4" /></button>
      </div>

      {msg && (
        <div className={`p-3 rounded-2xl border text-xs font-semibold ${msg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-700'}`}>{msg.text}</div>
      )}

      {today.map((b) => {
        const r = b.record;
        const audit = r?.source === 'student' ? AUDIT_TEXT[r.auditStatus] : null;
        return (
          <div key={b.batchId} className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 truncate">{b.name}</div>
                <div className="text-[11px] text-slate-500 flex items-center gap-1"><Clock className="w-3 h-3" /> {b.startTime}–{b.endTime} · {b.branch.title}</div>
              </div>
              {r && (
                <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold border ${r.source === 'staff' ? 'bg-blue-50 text-blue-700 border-blue-200' : audit?.cls}`}>
                  {r.source === 'staff' ? 'Marked by teacher' : audit?.text}
                </span>
              )}
            </div>

            {r?.source === 'student' && (
              <div className="text-[11px] text-slate-600 flex flex-wrap gap-x-3">
                <span>In {timeOf(r.punchInAt)}{r.status === 'late' ? ' (late)' : ''}</span>
                {r.punchOutAt && <span>Out {timeOf(r.punchOutAt)}</span>}
              </div>
            )}
            {r?.auditNote && (r.auditStatus === 'query' || r.auditStatus === 'rejected') && (
              <div className="text-[11px] px-3 py-2 rounded-xl bg-orange-50 text-orange-800"><b>Teacher:</b> {r.auditNote}</div>
            )}

            {!r && !b.branch.enabled && (
              <div className="text-[11px] text-slate-500">Self punch-in is not on for your branch yet. Your teacher will mark attendance.</div>
            )}
            {!r && b.branch.enabled && b.window === 'early' && (
              <div className="text-[11px] text-slate-500">Punch-in opens at {b.opensAt}.</div>
            )}
            {!r && b.branch.enabled && b.window === 'over' && (
              <div className="text-[11px] text-slate-500 flex items-center gap-1"><AlertTriangle className="w-3 h-3" /> Class time is over. Ask your teacher to mark today.</div>
            )}
            {!r && b.branch.enabled && b.window === 'open' && (
              <button onClick={() => { setMsg(null); setFlow(b); }} className="w-full py-3 rounded-xl bg-gradient-to-b from-orange-400 to-orange-600 hover:from-orange-400 hover:to-orange-500 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-[0_12px_32px_-8px_rgba(249,115,22,0.55)] cursor-pointer">
                <MapPin className="w-4 h-4" /> Punch In
              </button>
            )}
            {r?.source === 'student' && r.punchInAt && !r.punchOutAt && r.auditStatus !== 'rejected' && (
              <button onClick={() => punchOut(b)} disabled={busy === String(b.batchId)} className="w-full py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer">
                <LogOut className="w-3.5 h-3.5" /> {busy === String(b.batchId) ? 'Checking location…' : 'Punch Out'}
              </button>
            )}
          </div>
        );
      })}

      {flow && (
        <PunchFlow
          batch={flow}
          onClose={() => setFlow(null)}
          onDone={(text) => { setFlow(null); setMsg({ ok: true, text }); load(); }}
        />
      )}
    </div>
  );
}
