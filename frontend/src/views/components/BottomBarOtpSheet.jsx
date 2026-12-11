'use client';

import { X as CloseIcon, CheckCircle2 as CheckCircleIcon, ArrowRight as ArrowForwardIcon, Phone as CallIcon, GraduationCap as SchoolIcon, LogOut as LogoutIcon, User as PersonIcon, Mail as EmailIcon, Pencil as EditIcon, KeyRound as OtpIcon, BadgeCheck as IdIcon } from 'lucide-react';
import React, { useState, useEffect, useRef } from 'react';
import { apiService } from '../../services/apiService';
import { userModel } from '../../models/userModel';
import { getApiBase } from '../../models/apiClient';
import { saveStudent, logoutStudent } from '../../utils/studentSession';
import { getQuickLocationDetailsSync, ensureStudentLocation } from '../../utils/geoLocator';

/**
 * Student Login / Sign up sheet
 *   1. phone   → lead saved for the counsellor + OTP sent on WhatsApp
 *   2. otp     → 6-digit code (+ name/email for new students)
 *   3. success → Code Guru Student ID shown
 */
export default function BottomBarOtpSheet({
  isOpen,
  onClose,
  user,
  onLoginSuccess,
  onOpenContactModal
}) {
  const [renderSheet, setRenderSheet] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  const [step, setStep] = useState('phone');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [isRegistered, setIsRegistered] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [screenOtp, setScreenOtp] = useState(''); // temporary: OTP shown on screen (backend OTP_MODE=screen)
  const [student, setStudent] = useState(null);
  const [isNewStudent, setIsNewStudent] = useState(false);
  const leadIdRef = useRef(null);
  const [phoneLoading, setPhoneLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const phoneInputRef = useRef(null);
  const otpInputRef = useRef(null);
  const nameInputRef = useRef(null);

  const [showMyBatch, setShowMyBatch] = useState(true);

  // Fetch showMyBatchNav setting from backend
  useEffect(() => {
    try {
      fetch(`${getApiBase()}/settings`)
        .then(res => res.json())
        .then(data => {
          if (data && data.success && data.data && data.data.showMyBatchNav !== undefined) {
            setShowMyBatch(Boolean(data.data.showMyBatchNav));
          }
        })
        .catch(() => {});
    } catch (e) {}
  }, [isOpen]);

  // Handle open/close animation & state resets
  useEffect(() => {
    if (isOpen) {
      setRenderSheet(true);
      setIsClosing(false);
      setStep('phone');
      setOtp('');
      setErrorMsg('');
      setLoading(false);
      setPhoneLoading(false);
      leadIdRef.current = null;
    } else if (renderSheet) {
      setIsClosing(true);
      const timer = setTimeout(() => {
        setRenderSheet(false);
        setIsClosing(false);
      }, 300);
      return () => clearTimeout(timer);
    }
    // Only on open/close: logging in mid-flow must not reset the success step
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Resend countdown
  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const t = setTimeout(() => setResendIn(v => v - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  // Escape closes the modal (closing animation runs from the isOpen effect)
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!renderSheet) return null;

  const handleClose = () => {
    setIsClosing(true);
    setTimeout(() => {
      onClose();
    }, 280);
  };

  const cleanPhone = () => phone.replace(/[^0-9]/g, '').slice(-10);

  const getLocation = async () => {
    let locDetails = getQuickLocationDetailsSync();
    if (!locDetails.location || locDetails.location_source === 'unknown') {
      try {
        locDetails = await ensureStudentLocation();
      } catch (e) {}
    }
    return locDetails;
  };

  const requestOtp = async () => {
    const res = await userModel.sendOtp(cleanPhone());
    if (!res.success) {
      if (res.retryAfterSec) setResendIn(res.retryAfterSec);
      setErrorMsg(res.message || 'Could not send OTP. Please try again.');
      return false;
    }
    setIsRegistered(Boolean(res.isRegistered));
    setResendIn(res.resendAfterSec || 60);
    setScreenOtp(res.screenOtp || '');
    return true;
  };

  // STEP 1: Mobile number → save lead for counsellor (even if they drop off) → send WhatsApp OTP
  const handlePhoneNext = async (e) => {
    if (e) e.preventDefault();
    setErrorMsg('');

    const mobile = cleanPhone();
    if (!/^[6-9]\d{9}$/.test(mobile)) {
      setErrorMsg('Please enter a valid 10-digit mobile number');
      return;
    }

    setPhoneLoading(true);
    try {
      const locDetails = await getLocation();
      try {
        const leadRes = await apiService.submitLead({
          phone: mobile,
          name: 'Student Applicant',
          location: locDetails.location || 'Online Visitor',
          city: locDetails.city || '',
          state: locDetails.state || '',
          latitude: locDetails.latitude || null,
          longitude: locDetails.longitude || null,
          location_source: locDetails.location_source || 'unknown',
          course: 'Admission & Training Inquiry',
          notes: `Step 1: Mobile entered (${mobile}), OTP sent`,
          status: 'New'
        });
        const savedId = leadRes?.data?.id || leadRes?.data?._id || leadRes?.data?.leadId;
        if (savedId) leadIdRef.current = savedId;
        try { localStorage.setItem('codeguru_lead_submitted', mobile); } catch (err) {}
        if (typeof window !== 'undefined' && typeof window.fbq === 'function') {
          window.fbq('track', 'Lead');
        }
      } catch (leadErr) {
        console.warn('Lead submit (non-fatal):', leadErr);
      }

      const ok = await requestOtp();
      if (ok) {
        setOtp('');
        setStep('otp');
        setTimeout(() => otpInputRef.current?.focus(), 150);
      }
    } finally {
      setPhoneLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendIn > 0 || loading) return;
    setErrorMsg('');
    setLoading(true);
    try {
      if (await requestOtp()) setOtp('');
    } finally {
      setLoading(false);
    }
  };

  // STEP 2: Verify OTP → student account + Code Guru ID
  const handleVerify = async (e) => {
    if (e) e.preventDefault();
    setErrorMsg('');

    if (otp.length !== 6) {
      setErrorMsg('Please enter the 6-digit OTP sent on WhatsApp');
      otpInputRef.current?.focus();
      return;
    }
    const cleanName = name.trim();
    if (!isRegistered && cleanName.length < 2) {
      setErrorMsg('Please enter your full name');
      nameInputRef.current?.focus();
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid email address');
      return;
    }

    setLoading(true);
    try {
      const res = await userModel.verifyOtp({ phone: cleanPhone(), code: otp, name: cleanName, email: cleanEmail });
      if (!res.success) {
        if (res.needsName) {
          setIsRegistered(false);
          setTimeout(() => nameInputRef.current?.focus(), 50);
        }
        if (res.expired) setOtp('');
        setErrorMsg(res.message || 'Could not verify OTP. Please try again.');
        return;
      }

      saveStudent(res.student);
      setStudent(res.student);
      setIsNewStudent(Boolean(res.isNew));
      setStep('success');

      // Keep the CRM lead in sync with the verified details (non-fatal)
      if (leadIdRef.current) {
        apiService.updateLead(leadIdRef.current, {
          name: res.student.name,
          email: res.student.email || '',
          phone: res.student.phone,
          notes: `OTP verified. Student ID: ${res.student.studentId}`
        }).catch(() => {});
      }

      if (onLoginSuccess) onLoginSuccess(res.student);
      setTimeout(() => handleClose(), 3500);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await logoutStudent();
    handleClose();
  };

  const inputCard = 'cg-inset hover:border-slate-300 focus-within:bg-white focus-within:border-orange-400 focus-within:ring-4 focus-within:ring-orange-400/15 rounded-2xl px-3.5 py-3 flex items-center gap-2.5 transition-all';
  const primaryBtn = 'w-full py-3.5 sm:py-4 px-6 rounded-2xl cg-btn-3d font-bold text-base sm:text-[17px] tracking-wide flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed';
  const spinner = <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />;
  const errorBox = errorMsg && (
    <div className="mb-3.5 bg-rose-50 border border-rose-200 text-rose-600 px-3.5 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-2 animate-fadeIn">
      <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
      <span>{errorMsg}</span>
    </div>
  );

  const iconBadge = (Icon) => (
    <div className="mx-auto mb-3 w-14 h-14 rounded-2xl bg-gradient-to-b from-orange-400 to-orange-600 shadow-[0_14px_30px_-8px_rgba(249,115,22,0.6),inset_0_1px_0_0_rgba(255,255,255,0.45)] flex items-center justify-center">
      <Icon className="!w-6 !h-6 text-white" />
    </div>
  );

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col justify-end sm:justify-center items-center p-3 sm:p-4 pb-[max(18px,env(safe-area-inset-bottom,18px))] transition-opacity duration-300 ${
        isClosing ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      suppressHydrationWarning
    >
      {/* BACKDROP OVERLAY */}
      <div
        className="fixed inset-0 bg-slate-900/30 backdrop-blur-md animate-backdrop-in"
        onClick={handleClose}
      />

      {/* OUTER CARD */}
      <div
        className={`relative z-10 w-full max-w-[440px] mx-auto rounded-[32px] p-2.5 sm:p-3.5 bg-gradient-to-b from-white to-slate-50 shadow-[inset_0_1px_0_#fff,0_30px_80px_-20px_rgba(15,23,42,0.45),0_0_0_1px_rgba(15,23,42,0.05)] border border-white overflow-hidden transform transition-all duration-300 ease-out ${
          isClosing ? 'translate-y-full sm:translate-y-2 sm:scale-95 opacity-0' : 'animate-modal-slide-up'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ambient glow */}
        <div className="pointer-events-none absolute -top-16 left-1/2 -translate-x-1/2 w-64 h-64 bg-orange-400/25 blur-3xl rounded-full" />

        <div className="relative pt-0.5 pb-2 flex justify-center cursor-pointer" onClick={handleClose}>
          <div className="w-12 h-1.5 bg-slate-300 rounded-full hover:bg-slate-400 transition-colors" />
        </div>

        {/* INNER CARD (glass) */}
        <div
          className="relative w-full cg-3d rounded-[26px] px-6 sm:px-7 pt-5 pb-6 overflow-hidden flex flex-col"
          style={{
            background: 'radial-gradient(circle at 50% 0%, rgba(249, 115, 22, 0.14) 0%, rgba(249, 115, 22, 0) 60%), rgba(255,255,255,0.03)'
          }}
        >
          <button
            type="button"
            onClick={handleClose}
            className="absolute top-3.5 right-3.5 sm:top-4 sm:right-4 z-20 w-8 h-8 rounded-full cg-btn-white text-slate-500 flex items-center justify-center cursor-pointer"
            title="Close"
          >
            <CloseIcon className="!w-4 !h-4" />
          </button>

          {/* ---------------- ALREADY LOGGED IN ---------------- */}
          {user && step !== 'success' ? (
            <div className="flex flex-col gap-4 pt-2">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#fb923c] to-[#ea580c] text-white flex items-center justify-center shadow-[0_12px_28px_-6px_rgba(249,115,22,0.55)] mx-auto font-bold text-2xl">
                {user.name ? user.name[0] : 'S'}
              </div>
              <div className="text-center">
                <h3 className="text-xl font-bold text-slate-900 tracking-tight">{user.name}</h3>
                <p className="text-xs font-semibold text-slate-500 mt-0.5">+91 {user.phone}</p>
                {user.studentId && (
                  <span className="inline-flex items-center gap-1.5 mt-2 px-3 py-1 bg-orange-50 text-orange-700 border border-orange-200 text-xs font-bold rounded-full">
                    <IdIcon className="!w-3.5 !h-3.5 text-orange-400" />
                    {user.studentId}
                  </span>
                )}
              </div>

              <div className={`grid ${showMyBatch ? 'grid-cols-2' : 'grid-cols-1'} gap-2.5 mt-2`}>
                {showMyBatch && (
                  <a
                    href="/my-batch"
                    className="flex items-center justify-center gap-2 py-3 px-3 cg-btn-white rounded-2xl text-xs font-bold"
                  >
                    <SchoolIcon className="!w-4 !h-4 text-orange-600" />
                    <span>My Batches</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    if (onOpenContactModal) onOpenContactModal();
                  }}
                  className="flex items-center justify-center gap-2 py-3 px-3 bg-orange-50 text-orange-700 border border-orange-200 rounded-2xl text-xs font-bold hover:bg-orange-500/15 transition-colors"
                >
                  <CallIcon className="!w-4 !h-4 text-orange-400" />
                  <span>Call Support</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                className="w-full mt-1 py-3 text-xs font-bold text-rose-600 hover:bg-rose-50 rounded-2xl border border-rose-200 flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <LogoutIcon className="!w-4 !h-4" />
                <span>Logout Account</span>
              </button>
            </div>

          ) : step === 'phone' ? (
            /* ---------------- STEP 1: MOBILE NUMBER ---------------- */
            <form onSubmit={handlePhoneNext} className="flex flex-col pt-1">
              <div className="text-center mb-5">
                {iconBadge(CallIcon)}
                <h2 className="text-[25px] sm:text-[27px] font-bold text-slate-900 tracking-tight font-heading">
                  Login / Sign up
                </h2>
                <p className="text-xs sm:text-[13.5px] font-medium text-slate-500 mt-1">
                  Enter your mobile number. We will send an OTP on WhatsApp.
                </p>
              </div>

              {errorBox}

              <div className="cg-inset hover:border-slate-300 focus-within:bg-white focus-within:border-orange-400 focus-within:ring-4 focus-within:ring-orange-400/15 rounded-2xl px-4 py-3 sm:py-3.5 flex items-center gap-3 transition-all mb-4">
                <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-900 select-none shrink-0">
                  <span className="font-semibold text-slate-900">IN</span>
                  <span className="font-semibold text-slate-900">+91</span>
                </div>
                <div className="h-5 w-[1px] bg-slate-300 shrink-0" />
                <input
                  ref={phoneInputRef}
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  maxLength={10}
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value.replace(/[^0-9]/g, ''));
                    if (errorMsg) setErrorMsg('');
                  }}
                  placeholder="98765 43210"
                  className="w-full bg-transparent text-base sm:text-lg font-bold text-slate-900 placeholder:text-slate-500 outline-none tracking-wide"
                />
                {phone && (
                  <button
                    type="button"
                    onClick={() => { setPhone(''); if (errorMsg) setErrorMsg(''); }}
                    className="p-1 rounded-full text-slate-500 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer shrink-0"
                    title="Clear number"
                  >
                    <CloseIcon className="!w-4 !h-4" />
                  </button>
                )}
              </div>

              <button type="submit" disabled={phone.length < 10 || phoneLoading} className={primaryBtn}>
                {phoneLoading ? (
                  <>{spinner}<span>Sending OTP...</span></>
                ) : (
                  <><span>Get OTP on WhatsApp</span><ArrowForwardIcon className="!w-4 !h-4 text-white" /></>
                )}
              </button>

              <p className="text-xs sm:text-xs text-slate-500 text-center font-medium mt-4 sm:mt-5 leading-relaxed select-none">
                By continuing, you agree to our Terms &amp; Privacy Policy
              </p>
            </form>

          ) : step === 'otp' ? (
            /* ---------------- STEP 2: OTP (+ NAME FOR NEW STUDENTS) ---------------- */
            <form onSubmit={handleVerify} className="flex flex-col animate-fadeIn">
              <div className="flex items-center justify-between bg-orange-50 border border-orange-200 rounded-2xl px-3.5 py-2 mb-4">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-orange-400 shrink-0" />
                  <span className="text-xs font-bold text-slate-500">Mobile:</span>
                  <span className="text-xs font-semibold text-slate-900">+91 {phone}</span>
                </div>
                <button
                  type="button"
                  onClick={() => { setStep('phone'); setErrorMsg(''); }}
                  className="text-xs font-bold text-orange-600 hover:text-orange-700 flex items-center gap-1 cursor-pointer hover:underline"
                >
                  <EditIcon className="!w-3 !h-3" />
                  <span>Change</span>
                </button>
              </div>

              <div className="text-center mb-4">
                {iconBadge(OtpIcon)}
                <h2 className="text-[23px] sm:text-[25px] font-bold text-slate-900 tracking-tight font-heading">
                  {isRegistered ? 'Welcome back!' : 'Verify & Create Account'}
                </h2>
                <p className="text-xs sm:text-[13px] font-medium text-slate-500 mt-0.5">
                  {screenOtp ? 'Enter the 6-digit OTP shown below' : 'Enter the 6-digit OTP sent to your WhatsApp'}
                </p>
              </div>

              {errorBox}

              {screenOtp && (
                <div className="mb-3 rounded-xl border border-dashed border-orange-300 bg-orange-50 px-3 py-2 text-center">
                  <span className="block text-[10.5px] font-bold uppercase tracking-wide text-orange-700">Your OTP</span>
                  <span className="font-mono text-xl font-bold tracking-[0.35em] text-slate-900">{screenOtp}</span>
                </div>
              )}

              <div className="flex flex-col gap-1 mb-3">
                <label className="text-[10.5px] font-bold text-slate-500 pl-1">{screenOtp ? 'OTP' : 'WhatsApp OTP'}</label>
                <div className={inputCard}>
                  <OtpIcon className="!w-4 !h-4 text-slate-500 shrink-0" />
                  <input
                    ref={otpInputRef}
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => {
                      setOtp(e.target.value.replace(/[^0-9]/g, '').slice(0, 6));
                      if (errorMsg) setErrorMsg('');
                    }}
                    placeholder="______"
                    className="w-full bg-transparent text-lg font-bold text-slate-900 placeholder:text-slate-300 outline-none tracking-[0.5em]"
                  />
                </div>
              </div>

              {!isRegistered && (
                <>
                  <div className="flex flex-col gap-1 mb-3">
                    <label className="text-[10.5px] font-bold text-slate-500 pl-1">Full Name</label>
                    <div className={inputCard}>
                      <PersonIcon className="!w-4 !h-4 text-slate-500 shrink-0" />
                      <input
                        ref={nameInputRef}
                        type="text"
                        value={name}
                        autoComplete="name"
                        onChange={(e) => { setName(e.target.value); if (errorMsg) setErrorMsg(''); }}
                        placeholder="e.g. Rahul Sharma"
                        className="w-full bg-transparent text-sm font-bold text-slate-900 placeholder:text-slate-500 outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-col gap-1 mb-4">
                    <label className="text-[10.5px] font-bold text-slate-500 pl-1">
                      Email Address <span className="text-slate-500 font-medium">(Optional)</span>
                    </label>
                    <div className={inputCard}>
                      <EmailIcon className="!w-4 !h-4 text-slate-500 shrink-0" />
                      <input
                        type="email"
                        value={email}
                        autoComplete="email"
                        onChange={(e) => { setEmail(e.target.value); if (errorMsg) setErrorMsg(''); }}
                        placeholder="e.g. rahul@gmail.com (Optional)"
                        className="w-full bg-transparent text-sm font-bold text-slate-900 placeholder:text-slate-500 outline-none"
                      />
                    </div>
                  </div>
                </>
              )}

              <button type="submit" disabled={loading || otp.length !== 6} className={primaryBtn}>
                {loading ? (
                  <>{spinner}<span>Verifying...</span></>
                ) : (
                  <><span>{isRegistered ? 'Verify & Login' : 'Verify & Sign up'}</span><ArrowForwardIcon className="!w-4 !h-4 text-white" /></>
                )}
              </button>

              <button
                type="button"
                onClick={handleResend}
                disabled={resendIn > 0 || loading}
                className="mt-3 text-xs font-semibold text-slate-500 hover:text-orange-600 text-center cursor-pointer transition-colors disabled:cursor-default disabled:hover:text-slate-500"
              >
                {resendIn > 0 ? `Resend OTP in ${resendIn}s` : 'Didn’t get it? Resend OTP'}
              </button>
            </form>

          ) : (
            /* ---------------- STEP 3: SUCCESS + STUDENT ID ---------------- */
            <div className="py-6 text-center flex flex-col items-center gap-3.5 animate-fadeIn">
              <div className="w-18 h-18 rounded-full bg-emerald-50 border-4 border-emerald-100 text-emerald-500 flex items-center justify-center shadow-[0_12px_28px_-6px_rgba(16,185,129,0.4)] relative">
                <CheckCircleIcon className="!w-12 !h-12 text-emerald-400" />
                <div className="absolute inset-0 rounded-full border-2 border-emerald-400/60 animate-ping opacity-25" />
              </div>

              <div className="flex flex-col gap-1">
                <h3 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight font-heading">
                  {isNewStudent ? 'Welcome to Code Guru!' : 'Welcome back!'}
                </h3>
                <p className="text-xs sm:text-sm font-semibold text-slate-500 mt-1 max-w-xs leading-relaxed">
                  <strong className="text-slate-900 font-semibold">{student?.name}</strong>, your Student ID is
                </p>
                <span className="inline-flex items-center justify-center gap-2 self-center mt-1 px-4 py-2 bg-orange-50 text-orange-700 border border-orange-200 rounded-2xl text-lg font-black tracking-wide">
                  <IdIcon className="!w-5 !h-5 text-orange-400" />
                  {student?.studentId}
                </span>
              </div>

              <div className="w-full max-w-[200px] bg-slate-200 h-1.5 rounded-full overflow-hidden mt-2">
                <div className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full w-full animate-progress-fill" />
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
