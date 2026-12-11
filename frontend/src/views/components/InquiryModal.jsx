'use client';

import { Send as SendIcon, CheckCircle2 as CheckCircleIcon, X as CloseIcon, LocateFixed as MyLocationIcon, MapPin as MapPinIcon } from 'lucide-react';
import React, { useState, useEffect } from 'react';
import Logo from './Logo';
import AlertModal from './AlertModal';
import CourseDropdown from './CourseDropdown';
import { useContactFormController } from '../../controllers/useContactFormController';

export default function InquiryModal({ isOpen, onClose, onSubmitSuccess }) {
  const [renderModal, setRenderModal] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [isManualEdit, setIsManualEdit] = useState(false);

  const {
    formData,
    locationStatus,
    isDetectingLocation,
    locationData,
    manualCity,
    ipSuggestion,
    setManualCity,
    acceptIpSuggestion,
    retryLocationDetection,
    isCaptchaChecked,
    isSubmitting,
    isSubmitted,
    alertModalConfig,
    closeAlertModal,
    handleChange,
    handleSubmit,
    toggleCaptcha
  } = useContactFormController();

  useEffect(() => {
    if (isSubmitted) {
      onSubmitSuccess?.();
      const timer = setTimeout(() => {
        handleClose();
      }, 2500);
      return () => clearTimeout(timer);
    }
  }, [isSubmitted, onSubmitSuccess]);

  useEffect(() => {
    if (isOpen) {
      setRenderModal(true);
      setIsClosing(false);
    } else if (renderModal) {
      setIsClosing(true);
      const timer = setTimeout(() => {
        setRenderModal(false);
        setIsClosing(false);
      }, 260);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && renderModal && !isClosing) {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [renderModal, isClosing]);

  if (!renderModal) return null;

  const handleClose = () => {
    setIsClosing(true);
    setTimeout(() => {
      onClose();
    }, 260);
  };

  return (
    <>
      <AlertModal
        isOpen={alertModalConfig.isOpen}
        type={alertModalConfig.type}
        title={alertModalConfig.title}
        message={alertModalConfig.message}
        buttonText={alertModalConfig.buttonText}
        onClose={closeAlertModal}
      />

      <div
        onClick={handleClose}
        className={`fixed inset-0 z-50 flex items-center justify-center p-3 xxs:p-4 bg-slate-950/60 backdrop-blur-sm select-none transition-all duration-300 ${
          isClosing ? 'animate-backdrop-out' : 'animate-backdrop-in'
        }`}
      >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-lg rounded-[28px] overflow-hidden bg-gradient-to-b from-slate-900 to-slate-950 border border-white/10 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.7)] flex flex-col transition-all duration-300 transform ${
          isClosing ? 'animate-modal-slide-down' : 'animate-modal-slide-up'
        }`}
      >
        {/* ambient glow */}
        <div className="pointer-events-none absolute -top-16 left-1/2 -translate-x-1/2 w-64 h-64 bg-orange-500/20 blur-3xl rounded-full" />

        {/* Sticky Top Header (dark glass) */}
        <div className="relative bg-white/[0.04] backdrop-blur-2xl p-4 xxs:p-5 pr-11 xxs:pr-14 flex flex-col gap-2 shrink-0 border-b border-white/10">
          {/* Close Button (Positioned safely in top-right corner) */}
          <button
            suppressHydrationWarning
            onClick={handleClose}
            className="absolute top-3.5 right-3.5 xxs:top-4 xxs:right-4 z-20 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white/70 hover:text-white flex items-center justify-center transition-colors shrink-0 active:scale-90 cursor-pointer"
            title="Close"
          >
            <CloseIcon className="!w-4.5 !h-4.5" />
          </button>

          {/* Top Row: Mascot Icon + Brand Text Logo */}
          <div className="flex items-center gap-2 min-w-0 max-w-full overflow-hidden">
            <div className="w-7 h-7 xxs:w-8 xxs:h-8 rounded-full bg-white border border-white/10 p-0.5 flex items-center justify-center shrink-0 overflow-hidden shadow-sm">
              <img
                src="/logo-icon.png"
                alt="CodeGurru Mascot"
                className="w-full h-full object-contain rounded-full"
              />
            </div>
            <img
              src="/brand-text-logo.png"
              alt="CODE GURRU"
              className="h-4 min-[360px]:h-4.5 sm:h-5.5 w-auto max-w-[120px] min-[360px]:max-w-[150px] sm:max-w-[200px] object-contain shrink-1 min-w-0"
            />
          </div>

          {/* Bottom Row: Title & Subtitle */}
          <div className="flex flex-col gap-0.5">
            <h3 className="text-base xxs:text-lg font-bold font-heading tracking-tight text-white leading-tight">
              Get in Touch
            </h3>
            <p className="text-[10.5px] xxs:text-xs text-slate-400 font-medium">Quick Course & Placement Registration</p>
          </div>
        </div>

        {/* Scrollable Form Body */}
        <div className="relative p-4 xxs:p-5 flex flex-col gap-3.5 max-h-[80vh] overflow-y-auto">

          {isSubmitted && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 p-3 rounded-full flex items-center gap-2 text-xs xxs:text-sm font-bold animate-card-pop">
              <CheckCircleIcon className="!w-5 !h-5 text-emerald-400" />
              <span>Thank you! Your query has been submitted successfully. Our team will contact you shortly.</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-3.5" suppressHydrationWarning>
            
            {/* ROW 1: Name & Phone */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1 ml-2">
                  <span>Your Name</span>
                  <span className="text-rose-400 font-bold">*</span>
                </label>
                <input
                  suppressHydrationWarning
                  type="text"
                  name="name"
                  required
                  value={formData.name}
                  onChange={handleChange}
                  placeholder="e.g. Saurabh Kumar"
                  className="w-full px-4 py-2.5 rounded-full bg-white/5 border border-white/10 focus:border-orange-400 focus:ring-2 focus:ring-orange-400/20 text-white placeholder:text-slate-500 text-xs font-semibold outline-none transition-all"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1 ml-2">
                  <span>Your Phone</span>
                  <span className="text-rose-400 font-bold">*</span>
                </label>
                <input
                  suppressHydrationWarning
                  type="tel"
                  name="phone"
                  required
                  value={formData.phone}
                  onChange={handleChange}
                  placeholder="10 Digit Mobile Number"
                  maxLength={10}
                  className="w-full px-4 py-2.5 rounded-full bg-white/5 border border-white/10 focus:border-orange-400 focus:ring-2 focus:ring-orange-400/20 text-white placeholder:text-slate-500 text-xs font-semibold outline-none transition-all"
                />
              </div>
            </div>

            {/* ROW 2: Choose your course (CUSTOM DROPDOWN UI) */}
            <CourseDropdown
              label="Choose your course"
              name="course"
              value={formData.course}
              onChange={handleChange}
              dark
            />

            {/* ROW 3: Student Location (GPS Verification / Manual Entry) */}
            <div className="flex flex-col gap-1">
              {isDetectingLocation ? (
                <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-orange-500/10 border border-orange-500/25 text-orange-300 text-xs">
                  <div className="w-3.5 h-3.5 border-2 border-orange-400 border-t-transparent rounded-full animate-spin shrink-0" />
                  <span className="font-semibold">Detecting your location...</span>
                </div>
              ) : locationStatus === 'detected' && !isManualEdit ? (
                <div className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-200 text-xs">
                  <div className="flex items-center gap-2 truncate">
                    <MapPinIcon className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                    <span className="truncate font-bold">
                      {locationData.city}{locationData.state ? `, ${locationData.state}` : ''}
                    </span>
                    <span className="text-xs bg-emerald-500/15 text-emerald-300 px-2 py-0.5 rounded-full font-bold shrink-0">
                      GPS Verified
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsManualEdit(true);
                      setManualCity(locationData.city || '');
                    }}
                    className="text-xs font-bold text-emerald-300 hover:text-emerald-100 underline ml-2 shrink-0 cursor-pointer"
                  >
                    Change
                  </button>
                </div>
              ) : locationStatus === 'ip_approx' && !isManualEdit ? (
                <div className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-200 text-xs">
                  <div className="flex items-center gap-2 truncate">
                    <MapPinIcon className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                    <span className="truncate font-bold">
                      {manualCity || locationData.city}
                    </span>
                    <span className="text-xs bg-amber-500/15 text-amber-300 px-2 py-0.5 rounded-full font-bold shrink-0">
                      Approximate (IP)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsManualEdit(true)}
                    className="text-xs font-bold text-amber-300 hover:text-amber-100 underline ml-2 shrink-0 cursor-pointer"
                  >
                    Change
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-300 flex items-center justify-between ml-2">
                    <span className="flex items-center gap-1">
                      <span>Your Current City</span>
                      <span className="text-rose-400 font-bold">*</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setIsManualEdit(false);
                        retryLocationDetection();
                      }}
                      className="text-xs text-orange-400 hover:text-orange-300 font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <MyLocationIcon className="!w-3 !h-3" />
                      <span>Auto-detect</span>
                    </button>
                  </label>
                  <input
                    suppressHydrationWarning
                    type="text"
                    name="manualCity"
                    required
                    value={manualCity}
                    onChange={setManualCity}
                    placeholder="Enter your city (e.g. Pune, Lucknow, Ayodhya)"
                    className="w-full px-4 py-2.5 rounded-full bg-white/5 border border-white/10 focus:border-orange-400 focus:ring-2 focus:ring-orange-400/20 text-white placeholder:text-slate-500 text-xs font-semibold outline-none transition-all"
                  />
                  {ipSuggestion && !manualCity && (
                    <div className="flex items-center gap-1.5 text-xs text-slate-400 ml-2">
                      <span>Near:</span>
                      <button
                        type="button"
                        onClick={() => {
                          acceptIpSuggestion();
                          setIsManualEdit(false);
                        }}
                        className="text-orange-400 hover:underline font-bold cursor-pointer"
                      >
                        {ipSuggestion.city} (approximate internet location)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ROW 4: Submit Button */}
            <button
              suppressHydrationWarning
              type="submit"
              disabled={isSubmitting || isSubmitted}
              className={`w-full text-white font-bold text-xs py-3 px-4 rounded-full transition-all duration-200 flex items-center justify-center gap-2 mt-1 ${
                isSubmitting || isSubmitted
                  ? 'bg-slate-700 cursor-not-allowed opacity-80'
                  : 'bg-gradient-to-b from-orange-400 to-orange-600 hover:from-orange-400 hover:to-orange-500 shadow-[0_12px_32px_-8px_rgba(249,115,22,0.55)] cursor-pointer active:scale-[0.99]'
              }`}
            >
              {isSubmitting ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Submitting Query...</span>
                </>
              ) : isDetectingLocation ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Detecting Location...</span>
                </>
              ) : (
                <>
                  <span>SEND QUERY</span>
                  <SendIcon className="!w-4 !h-4" />
                </>
              )}
            </button>

          </form>
        </div>
      </div>
    </div>
    </>
  );
}
