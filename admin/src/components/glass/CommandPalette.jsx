/**
 * COMMAND PALETTE (Ctrl/⌘ + K) — type to jump to any screen the staff member can open.
 * Rendered in a portal on <body> so the glass sidebar's backdrop blur cannot trap it.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Search, CornerDownLeft, X } from 'lucide-react';
import { EASE } from './GlassKit';

export default function CommandPalette({ open, onClose, sections = [], onPick }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const items = useMemo(() => {
    const all = sections.flatMap((s) => s.items.map((it) => ({ ...it, section: s.title })));
    const needle = q.trim().toLowerCase();
    if (!needle) return all;
    return all.filter((it) => `${it.label} ${it.section} ${it.keywords || ''}`.toLowerCase().includes(needle));
  }, [sections, q]);

  useEffect(() => {
    if (open) {
      setQ('');
      setActive(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);
  useEffect(() => { setActive(0); }, [q]);
  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-idx="${active}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); const it = items[active]; if (it) { onPick(it.id); onClose(); } }
    else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[100000] flex items-start justify-center pt-[12vh] px-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, pointerEvents: 'none' }}
          transition={{ duration: 0.2 }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
          style={{ background: 'rgba(40, 20, 12, 0.28)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' }}
        >
          <motion.div
            role="dialog" aria-modal="true" aria-label="Search screens"
            className="cg-glass-strong w-full max-w-lg rounded-[26px] overflow-hidden"
            initial={{ opacity: 0, scale: 0.94, y: -12, filter: 'blur(8px)' }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, scale: 0.96, y: -8 }}
            transition={{ duration: 0.32, ease: EASE }}
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/40 dark:border-white/10">
              <span className="w-7 h-7 rounded-full cg-orb shrink-0" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={onKey}
                placeholder="Ask or search… (fees, attendance, students)"
                className="flex-1 bg-transparent outline-none text-[15px] font-medium cg-ink placeholder:text-slate-400"
                aria-label="Search screens"
              />
              <button onClick={onClose} className="p-1.5 rounded-full hover:bg-white/50 dark:hover:bg-white/10 cg-ink-2 cursor-pointer" aria-label="Close search">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div ref={listRef} className="max-h-[52vh] overflow-y-auto p-2 cg-scroll">
              {items.length === 0 && (
                <div className="px-4 py-8 text-center text-sm cg-ink-2">
                  <Search className="w-5 h-5 mx-auto mb-2 opacity-60" />
                  Nothing matches “{q}”.
                </div>
              )}
              {items.map((it, i) => {
                const Icon = it.icon;
                const on = i === active;
                return (
                  <button
                    key={it.id}
                    data-idx={i}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => { onPick(it.id); onClose(); }}
                    className="relative w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-left cursor-pointer"
                  >
                    <span className={`absolute inset-0 rounded-2xl transition-all duration-150 ${on ? 'bg-white/80 dark:bg-white/10 shadow-sm scale-100' : 'bg-transparent scale-[0.98]'}`} />
                    <span className="relative w-8 h-8 rounded-full bg-white/70 dark:bg-white/10 flex items-center justify-center shrink-0">
                      {Icon && <Icon className="w-4 h-4 cg-ink" />}
                    </span>
                    <span className="relative flex-1 min-w-0">
                      <span className="block text-[13.5px] font-semibold cg-ink truncate">{it.label}</span>
                      <span className="block text-[11px] cg-ink-2 uppercase tracking-wider">{it.section}</span>
                    </span>
                    {on && <CornerDownLeft className="relative w-4 h-4 cg-ink-2" />}
                  </button>
                );
              })}
            </div>
            <div className="px-4 py-2.5 border-t border-white/40 dark:border-white/10 flex items-center gap-4 text-[11px] cg-ink-2">
              <span><kbd className="px-1.5 py-0.5 rounded-md bg-white/60 dark:bg-white/10 font-semibold">↑↓</kbd> move</span>
              <span><kbd className="px-1.5 py-0.5 rounded-md bg-white/60 dark:bg-white/10 font-semibold">Enter</kbd> open</span>
              <span><kbd className="px-1.5 py-0.5 rounded-md bg-white/60 dark:bg-white/10 font-semibold">Esc</kbd> close</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
