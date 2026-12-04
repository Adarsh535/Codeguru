/**
 * ============================================================================
 * LOGIN ROUTE PAGE: /login
 * ============================================================================
 * Students log in with their mobile number + WhatsApp OTP. This page simply
 * opens the login sheet (or shows the logged-in student).
 */

'use client';

import { Smartphone as PhoneIcon, BadgeCheck as IdIcon } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useModals } from '../../context/ModalsContext';
import { getCachedStudent } from '../../utils/studentSession';

export default function LoginPage() {
  const { openOtpSheet } = useModals();
  const [student, setStudent] = useState(null);

  useEffect(() => {
    const sync = () => setStudent(getCachedStudent());
    sync();
    if (!getCachedStudent()) openOtpSheet();
    window.addEventListener('codeguru_user_updated', sync);
    return () => window.removeEventListener('codeguru_user_updated', sync);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-[60vh] bg-slate-50 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white p-8 rounded-2xl border border-slate-200/80 shadow-xl space-y-6 text-center">
        <div className="w-12 h-12 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center mx-auto">
          {student ? <IdIcon className="w-6 h-6" /> : <PhoneIcon className="w-6 h-6" />}
        </div>

        {student ? (
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Hi, {student.name}</h1>
            <p className="text-sm font-semibold text-slate-500">
              Student ID <span className="text-slate-900 font-bold">{student.studentId}</span>
            </p>
            <div className="flex gap-2 pt-3">
              <Link href="/my-batch" className="flex-1 py-3 rounded-xl bg-slate-900 text-white text-sm font-bold">My Batch</Link>
              <Link href="/profile" className="flex-1 py-3 rounded-xl border border-slate-200 text-slate-800 text-sm font-bold">Profile</Link>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Student Login</h1>
            <p className="text-xs font-semibold text-slate-500">
              Login or sign up with your mobile number. We send a one-time code on WhatsApp.
            </p>
            <button
              type="button"
              onClick={() => openOtpSheet()}
              className="w-full py-3.5 bg-orange-500 hover:bg-orange-600 text-white font-bold text-sm rounded-xl transition shadow-md"
            >
              Login with Mobile Number
            </button>
          </div>
        )}

        <div className="text-xs text-slate-400">
          <Link href="/" className="hover:text-orange-600 font-bold">
            ← Return to Homepage
          </Link>
        </div>
      </div>
    </div>
  );
}
