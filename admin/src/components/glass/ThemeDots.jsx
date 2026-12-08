/**
 * THEME DOTS — pick the colour theme of the whole admin.
 * Sets <html data-tema="…">; the CSS variables (--a1, --a2 …) are registered
 * with @property and transition, so every screen flows to the new colour.
 * The choice is remembered on this computer (localStorage).
 */
import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';

export const THEMES = [
  { id: 'glass', label: 'Glass (coral)', dot: 'linear-gradient(135deg, #f27a5e, #d6472f)' },
  { id: 'aurora', label: 'Aurora (purple)', dot: 'linear-gradient(135deg, #8b5cf6, #22d3ee)' },
  { id: 'sunset', label: 'Sunset (orange)', dot: 'linear-gradient(135deg, #ff5e62, #ffb347)' },
  { id: 'neon', label: 'Neon (green)', dot: 'linear-gradient(135deg, #a3ff3c, #2dffb3)' },
  { id: 'ocean', label: 'Ocean (blue)', dot: 'linear-gradient(135deg, #3b82f6, #2dd4bf)' }
];
const KEY = 'cg_accent_theme';

export const readTheme = () => {
  try {
    const t = localStorage.getItem(KEY);
    return THEMES.some((x) => x.id === t) ? t : 'glass';
  } catch { return 'glass'; }
};

export const applyTheme = (id) => {
  const root = document.documentElement;
  if (id === 'glass') delete root.dataset.tema;
  else root.dataset.tema = id;
  try { localStorage.setItem(KEY, id); } catch { /* ignore */ }
};

export default function ThemeDots({ className = '' }) {
  const [theme, setTheme] = useState(readTheme);
  useEffect(() => { applyTheme(theme); }, [theme]);

  return (
    <div
      role="radiogroup"
      aria-label="Colour theme"
      className={`flex items-center gap-1.5 px-2 py-1.5 rounded-full bg-white/40 dark:bg-white/5 border border-white/50 dark:border-white/10 ${className}`}
    >
      {THEMES.map((t) => {
        const on = t.id === theme;
        return (
          <button
            key={t.id}
            role="radio"
            aria-checked={on}
            aria-label={t.label}
            title={t.label}
            onClick={() => setTheme(t.id)}
            className="relative w-6 h-6 rounded-full flex items-center justify-center cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            {on && (
              <motion.span
                layoutId="theme-dot-ring"
                className="absolute inset-0 rounded-full ring-2 ring-slate-900/70 dark:ring-white/80"
                transition={{ type: 'spring', stiffness: 500, damping: 32 }}
              />
            )}
            <motion.span
              className="w-[18px] h-[18px] rounded-full shadow-sm"
              style={{ background: t.dot }}
              whileHover={{ scale: 1.18 }}
              whileTap={{ scale: 0.9 }}
              animate={{ scale: on ? 0.82 : 1 }}
            />
          </button>
        );
      })}
    </div>
  );
}
