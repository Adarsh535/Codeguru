import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';

// Fixed status colours only (never blue/indigo/purple/sky — tailwind.config.js
// remaps those to the admin's selectable accent theme, so a status badge built
// from them silently shifts hue, or collides with another status, whenever
// someone picks a different colour theme in the top bar).
export const LEAD_STATUSES = [
  { value: 'New', dot: 'bg-teal-500', badge: 'bg-teal-50 text-teal-700 border-teal-200' },
  { value: 'Contacted', dot: 'bg-amber-500', badge: 'bg-amber-50 text-amber-700 border-amber-200' },
  { value: 'In Progress', dot: 'bg-orange-500', badge: 'bg-orange-50 text-orange-700 border-orange-200' },
  { value: 'Enrolled', dot: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
];

/**
 * A pill-shaped status select that looks the same as the app's other
 * controls in every state, including the open menu — unlike a native
 * <select>, whose option list is drawn by the OS/browser and can't be
 * themed. The menu is portaled to <body> and positioned from the
 * trigger's own bounding box, so it is never clipped by a scrolling or
 * `overflow-hidden` ancestor (e.g. the leads table's card wrapper).
 */
export default function StatusDropdown({ value, onChange, disabled, title, options = LEAD_STATUSES }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, width: 0 });
  const btnRef = useRef(null);
  const menuRef = useRef(null);

  const current = options.find((o) => o.value === value) || options[0];

  const openMenu = () => {
    if (disabled || !btnRef.current) return;
    const rect = btnRef.current.getBoundingClientRect();
    setPos({ top: rect.bottom + 6, left: rect.left, width: Math.max(rect.width, 170) });
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;

    const handlePointer = (e) => {
      if (btnRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const handleKeyDown = (e) => { if (e.key === 'Escape') setOpen(false); };
    const handleReposition = () => setOpen(false);

    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('touchstart', handlePointer);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);

    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('touchstart', handlePointer);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        ref={btnRef}
        disabled={disabled}
        title={title}
        onClick={() => (open ? setOpen(false) : openMenu())}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-black border outline-none whitespace-nowrap transition-all ${
          disabled ? 'cursor-not-allowed opacity-80' : 'cursor-pointer hover:brightness-95 active:scale-95'
        } ${current.badge} ${open ? 'ring-3 ring-offset-1 ring-current/20' : ''}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${current.dot}`} />
        <span>{current.value}</span>
        {!disabled && (
          <svg
            className={`w-3 h-3 shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={3}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        )}
      </button>

      {open && createPortal(
        <div
          ref={menuRef}
          role="listbox"
          style={{ position: 'fixed', top: pos.top, left: pos.left, minWidth: pos.width }}
          className="z-[9999] bg-white border border-slate-200/90 rounded-2xl shadow-[0_14px_36px_rgba(0,0,0,0.14),0_4px_12px_rgba(0,0,0,0.05)] p-1.5 flex flex-col gap-0.5 animate-fade-in"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => { onChange(opt.value); setOpen(false); }}
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left text-xs font-bold transition-colors cursor-pointer ${
                  isSelected ? 'bg-slate-50 text-slate-900' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className={`w-2 h-2 rounded-full shrink-0 ${opt.dot}`} />
                <span className="flex-1">{opt.value}</span>
                {isSelected && (
                  <svg className="w-3.5 h-3.5 text-slate-400 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                    <path
                      fillRule="evenodd"
                      d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                      clipRule="evenodd"
                    />
                  </svg>
                )}
              </button>
            );
          })}
        </div>,
        document.body
      )}
    </>
  );
}
