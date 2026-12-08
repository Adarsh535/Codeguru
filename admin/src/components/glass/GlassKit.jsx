/**
 * GLASS KIT — small animated pieces used by the glass dashboard and shell.
 *   Odometer   : number that rolls in digit by digit (blur while moving)
 *   Sparkline  : tiny line that draws itself, dot on the last point
 *   ProgressRing : ring that fills to a percent
 *   StudentAvatar: student photo (staff endpoint) or gradient initials
 *   inr / inrShort : rupee formatting
 */
import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { studentModel } from '../../models/studentModel';

export const EASE = [0.22, 1, 0.36, 1];
export const SPRING = { type: 'spring', stiffness: 260, damping: 30 };

export const inr = (n) => `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;
export const inrShort = (n) => {
  const v = Math.abs(Number(n || 0));
  const sign = Number(n) < 0 ? '-' : '';
  if (v >= 1e7) return `${sign}₹${(v / 1e7).toFixed(v >= 1e8 ? 0 : 1).replace(/\.0$/, '')}Cr`;
  if (v >= 1e5) return `${sign}₹${(v / 1e5).toFixed(v >= 1e6 ? 0 : 1).replace(/\.0$/, '')}L`;
  if (v >= 1e3) return `${sign}₹${(v / 1e3).toFixed(v >= 1e4 ? 0 : 1).replace(/\.0$/, '')}K`;
  return `${sign}₹${Math.round(v)}`;
};

// Fade + rise + un-blur, used for staggered entrances
export const rise = {
  hidden: { opacity: 0, y: 18, filter: 'blur(10px)' },
  show: (i = 0) => ({
    opacity: 1, y: 0, filter: 'blur(0px)',
    transition: { duration: 0.7, ease: EASE, delay: 0.06 * i },
    transitionEnd: { filter: 'none' }
  })
};

/* ------------------------------------------------------------------ */
/* ODOMETER                                                            */
/* ------------------------------------------------------------------ */
const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const STEP = 1.1; // em per digit row

function DigitColumn({ digit, delay, reduce }) {
  return (
    <span className="relative inline-block overflow-hidden align-top" style={{ height: `${STEP}em` }}>
      <span className="invisible block" style={{ height: `${STEP}em`, lineHeight: `${STEP}em` }}>0</span>
      <motion.span
        className="absolute left-0 top-0 flex flex-col"
        initial={reduce ? false : { y: '0em' }}
        animate={{ y: `-${digit * STEP}em`, filter: reduce ? 'blur(0px)' : ['blur(0px)', 'blur(2.5px)', 'blur(0px)'] }}
        transition={{
          y: { type: 'spring', stiffness: 55, damping: 15, mass: 0.9, delay },
          filter: { duration: 1, delay, times: [0, 0.35, 1] }
        }}
      >
        {DIGITS.map((n) => (
          <span key={n} className="block text-center" style={{ height: `${STEP}em`, lineHeight: `${STEP}em` }}>{n}</span>
        ))}
      </motion.span>
    </span>
  );
}

/** Rolls the digits of a formatted value ("₹1,23,456", "98%", "128"). */
export function Odometer({ value, className = '', delay = 0 }) {
  const reduce = useReducedMotion();
  const text = String(value ?? '');
  const chars = text.split('');
  const total = chars.length;
  return (
    <span className={`inline-flex items-start tabular-nums ${className}`} aria-label={text} role="text">
      {chars.map((ch, i) => {
        const fromRight = total - i;
        if (/\d/.test(ch)) {
          return <DigitColumn key={`d${fromRight}`} digit={Number(ch)} delay={delay + fromRight * 0.06} reduce={reduce} aria-hidden />;
        }
        return (
          <span key={`c${fromRight}-${ch}`} aria-hidden className="inline-block" style={{ height: `${STEP}em`, lineHeight: `${STEP}em` }}>{ch}</span>
        );
      })}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* SPARKLINE                                                           */
/* ------------------------------------------------------------------ */
// Smooth path that never overshoots the data (monotone cubic, like d3 curveMonotoneX):
// a flat run of zeros stays on the zero line instead of dipping below it.
export const smoothPath = (pts) => {
  const n = pts.length;
  if (!n) return '';
  if (n < 3) return pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ');
  const dx = [];
  const m = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1][0] - pts[i][0];
    m[i] = dx[i] ? (pts[i + 1][1] - pts[i][1]) / dx[i] : 0;
  }
  const t = [m[0]];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  t[n - 1] = m[n - 2];
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i];
    const b = t[i + 1] / m[i];
    const h = a * a + b * b;
    if (h > 9) { const k = 3 / Math.sqrt(h); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h3 = dx[i] / 3;
    d += ` C${pts[i][0] + h3},${pts[i][1] + t[i] * h3} ${pts[i + 1][0] - h3},${pts[i + 1][1] - t[i + 1] * h3} ${pts[i + 1][0]},${pts[i + 1][1]}`;
  }
  return d;
};

// Catmull-Rom smoothing (kept for reference; may overshoot)
export const catmullPath = (pts) => {
  if (!pts.length) return '';
  if (pts.length === 1) return `M${pts[0][0]},${pts[0][1]}`;
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${c1x},${c1y} ${c2x},${c2y} ${p2[0]},${p2[1]}`;
  }
  return d;
};

export function Sparkline({ data = [], color = 'var(--cg-coral)', width = 92, height = 34, delay = 0.3, label = '' }) {
  const reduce = useReducedMotion();
  const pts = useMemo(() => {
    const vals = data.length ? data : [0, 0];
    const max = Math.max(...vals);
    const min = Math.min(...vals);
    const span = max - min || 1;
    return vals.map((v, i) => [
      4 + (i / Math.max(vals.length - 1, 1)) * (width - 8),
      height - 5 - ((v - min) / span) * (height - 10)
    ]);
  }, [data, width, height]);
  const last = pts[pts.length - 1];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible" role="img" aria-label={label}>
      {label && <title>{label}</title>}
      <motion.path
        d={smoothPath(pts)}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={reduce ? false : { pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 1.2, ease: EASE, delay }}
      />
      {last && (
        <motion.circle
          cx={last[0]} cy={last[1]} r="3.5" fill={color} stroke="rgba(255,255,255,0.9)" strokeWidth="1.5"
          initial={reduce ? false : { scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 400, damping: 18, delay: delay + 1.05 }}
        />
      )}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* PROGRESS RING                                                       */
/* ------------------------------------------------------------------ */
export function ProgressRing({ percent = 0, size = 170, stroke = 9, children }) {
  const reduce = useReducedMotion();
  const r = (size - stroke) / 2;
  const p = Math.max(0, Math.min(100, Number(percent) || 0)) / 100;
  const angle = p * 2 * Math.PI - Math.PI / 2;
  const cx = size / 2 + r * Math.cos(angle);
  const cy = size / 2 + r * Math.sin(angle);
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute inset-0 -rotate-0">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#fff" strokeWidth={stroke} strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          initial={reduce ? false : { pathLength: 0 }}
          animate={{ pathLength: p }}
          transition={{ duration: 1.6, ease: EASE, delay: 0.35 }}
        />
        {p > 0 && (
          <motion.circle
            r={stroke / 2 + 1.5} fill="#fff" stroke="var(--cg-coral)" strokeWidth="2.5"
            initial={reduce ? false : { opacity: 0, cx: size / 2, cy: stroke / 2 }}
            animate={{ opacity: 1, cx, cy }}
            transition={{ duration: 1.6, ease: EASE, delay: 0.35 }}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* STUDENT AVATAR                                                      */
/* ------------------------------------------------------------------ */
const GRADS = [
  'from-amber-300 to-rose-400', 'from-sky-300 to-indigo-400', 'from-emerald-300 to-teal-500',
  'from-fuchsia-300 to-purple-500', 'from-orange-300 to-red-500', 'from-lime-300 to-emerald-500'
];
export const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || '?';

export function StudentAvatar({ student, size = 40, index = 0, className = '' }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let alive = true;
    let made = '';
    if (student?.hasPhoto && student?._id) {
      studentModel.photo(student._id)
        .then((p) => { if (p?.url) { made = p.url; if (alive) setUrl(p.url); else URL.revokeObjectURL(p.url); } })
        .catch(() => {});
    }
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [student?._id, student?.hasPhoto]);
  return (
    <div
      className={`rounded-full overflow-hidden ring-[3px] ring-white/85 shadow-lg shrink-0 bg-gradient-to-br ${GRADS[index % GRADS.length]} flex items-center justify-center text-white font-bold ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.34 }}
      title={student?.name || ''}
    >
      {url ? <img src={url} alt={student?.name || 'Student'} className="w-full h-full object-cover" /> : initials(student?.name)}
    </div>
  );
}
