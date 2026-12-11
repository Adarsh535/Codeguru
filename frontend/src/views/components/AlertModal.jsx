'use client';

import { Check as CheckRoundedIcon, AlertCircle as PriorityHighRoundedIcon, Trash2 as DeleteOutlineRoundedIcon } from 'lucide-react';
import { createPortal } from 'react-dom';
import React from 'react';

/**
 * AlertModal component replicating SweetAlert style popups
 * Features:
 * - Floating top circular badge overlapping the modal card
 * - Customizable themes (success, error/warning)
 * - Smooth backdrop blur & scale-in pop animation
 */
export default function AlertModal({ 
  isOpen, 
  type = 'success', // 'success' | 'error'
  title, 
  message, 
  buttonText = 'Done',
  onClose 
}) {
  if (!isOpen) return null;

  const isSuccess = type === 'success';

  // Portal to <body> so the modal is never trapped under the page header's stacking context
  return createPortal(
    <div 
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm select-none animate-backdrop-in"
      onClick={onClose}
    >
      <div 
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-sm bg-white dark:bg-slate-900 rounded-[26px] p-6 sm:p-7 text-center shadow-[0_30px_70px_-20px_rgba(15,23,42,0.35)] border border-slate-100 dark:border-slate-800 animate-pop-scale-in mt-6"
      >
        {/* TOP FLOATING OVERLAPPING CIRCULAR ICON BADGE */}
        <div 
          className={`absolute -top-10 left-1/2 -translate-x-1/2 w-20 h-20 rounded-full flex items-center justify-center shadow-[0_14px_30px_-8px_rgba(0,0,0,0.35),inset_0_1px_0_0_rgba(255,255,255,0.4)] ring-4 ring-white dark:ring-slate-900 transition-transform duration-300 ${
            isSuccess
              ? 'bg-gradient-to-b from-emerald-400 to-emerald-600 text-white'
              : 'bg-gradient-to-b from-rose-400 to-rose-600 text-white'
          }`}
        >
          {isSuccess ? (
            <CheckRoundedIcon className="!w-12 !h-12 text-white stroke-[2.5]" />
          ) : (
            <PriorityHighRoundedIcon className="!w-11 !h-11 text-white" />
          )}
        </div>

        {/* TITLE */}
        <h3 className="text-2xl font-semibold text-slate-800 dark:text-white font-heading tracking-tight mt-6 mb-2">
          {title || (isSuccess ? 'Thank You!' : 'Ooops')}
        </h3>

        {/* MESSAGE */}
        <p className="text-slate-600 dark:text-slate-300 text-sm font-medium leading-relaxed mb-6 px-2">
          {message}
        </p>

        {/* DONE / ACTION BUTTON */}
        <button
          type="button"
          onClick={onClose}
          className={`w-full font-bold text-sm py-3.5 px-6 rounded-2xl text-white shadow-md transition-all duration-200 cursor-pointer active:scale-[0.98] ${
            isSuccess 
              ? 'bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800' 
              : 'bg-[#e53935] hover:bg-[#d32f2f] active:bg-[#c62828]'
          }`}
        >
          {buttonText}
        </button>
      </div>
    </div>
  , document.body);
}
