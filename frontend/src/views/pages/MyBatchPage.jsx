'use client';

/**
 * MY BATCH — student portal page.
 * Login check here; everything else (attendance, fees, syllabus, results,
 * ID card, certificate) lives in StudentPortal and comes from /api/portal/me.
 */
import React, { useEffect, useState } from 'react';
import { GraduationCap, BadgeCheck, LifeBuoy, MapPin } from 'lucide-react';
import { useModals } from '../../context/ModalsContext';
import { getCachedStudent, refreshStudent } from '../../utils/studentSession';
import StudentPortal from '../portal/StudentPortal';

const STATUS_LABEL = {
  registered: 'Registered',
  admitted: 'Admitted student',
  active: 'Active student',
  completed: 'Course completed',
  dropped: 'Inactive'
};

export default function MyBatchPage() {
  const modals = useModals();
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [portal, setPortal] = useState(null);
  const [photoUrl, setPhotoUrl] = useState('');

  // Logged-in student (verified by WhatsApp OTP)
  useEffect(() => {
    let alive = true;
    const onUserChange = () => { if (alive) setUser(getCachedStudent()); };
    refreshStudent()
      .catch(() => getCachedStudent())
      .then((student) => { if (alive) { setUser(student || null); setChecking(false); } });
    window.addEventListener('codeguru_user_updated', onUserChange);
    return () => {
      alive = false;
      window.removeEventListener('codeguru_user_updated', onUserChange);
    };
  }, []);

  const st = portal?.student;
  const name = st?.name || user?.name || 'Code Guru Student';
  const status = st?.status || user?.status;

  return (
    <div className="w-full max-w-6xl mx-auto px-3 sm:px-6 py-6 space-y-6 animate-fadeIn">
      {/* PORTAL BANNER */}
      <div className="bg-gradient-to-b from-slate-900 to-slate-950 border border-white/10 p-6 sm:p-8 rounded-[26px] text-white shadow-[0_24px_60px_-20px_rgba(0,0,0,0.5)] relative overflow-hidden">
        <div className="absolute -right-16 -top-16 w-64 h-64 rounded-full bg-orange-500/15 blur-2xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-500 text-white font-bold text-xl sm:text-2xl flex items-center justify-center border-2 border-white/20 shadow-md overflow-hidden">
              {photoUrl ? <img src={photoUrl} alt={name} className="w-full h-full object-cover" /> : (name[0]?.toUpperCase() || 'S')}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-amber-400 bg-amber-400/10 px-2.5 py-0.5 rounded-full border border-amber-400/20 flex items-center gap-1">
                  <BadgeCheck className="w-3 h-3" /> {user ? (STATUS_LABEL[status] || 'Student portal') : 'Student portal'}
                </span>
                {(st?.studentId || user?.studentId) && (
                  <span className="font-mono text-xs text-slate-200 bg-white/10 px-2 py-0.5 rounded">{st?.studentId || user?.studentId}</span>
                )}
              </div>
              <h1 className="text-xl sm:text-2xl font-bold font-heading text-white tracking-tight">{user ? name : 'My Batch'}</h1>
              <p className="text-xs text-slate-300 font-medium flex flex-wrap items-center gap-x-2">
                {user ? <span>+91 {st?.phone || user.phone}</span> : <span>Login to see your batch, fees, ID card and certificate</span>}
                {portal?.branch?.title && <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{portal.branch.title}</span>}
              </p>
            </div>
          </div>
          {user && (
            <a href="/chat" className="self-start md:self-auto px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs transition-all flex items-center gap-1.5 border border-white/10">
              <LifeBuoy className="w-4 h-4 text-amber-400" /> Ask mentor / office
            </a>
          )}
        </div>
      </div>

      {checking ? (
        <div className="bg-white p-12 rounded-[26px] border border-slate-200/90 shadow-[0_18px_40px_-20px_rgba(15,23,42,0.25)] text-center text-xs font-semibold text-slate-400">Loading…</div>
      ) : !user ? (
        <div className="bg-white p-12 rounded-[26px] border border-slate-200/90 shadow-[0_18px_40px_-20px_rgba(15,23,42,0.25)] text-center flex flex-col items-center gap-3">
          <GraduationCap className="w-12 h-12 text-slate-300" />
          <h3 className="text-lg font-bold text-slate-800 font-heading">Login to see your batch</h3>
          <p className="text-xs text-slate-500 max-w-sm">Login with your mobile number (WhatsApp OTP) to see your batch, attendance, fees, ID card and certificate.</p>
          <button onClick={() => modals.openOtpSheet()} className="mt-2 px-5 py-2.5 rounded-xl bg-gradient-to-b from-orange-400 to-orange-600 text-white font-bold text-xs shadow-[0_12px_32px_-8px_rgba(249,115,22,0.55)] cursor-pointer">
            Login / Sign up →
          </button>
        </div>
      ) : (
        <StudentPortal key={user.studentId || user.phone} onData={setPortal} onPhotoUrl={setPhotoUrl} />
      )}
    </div>
  );
}
