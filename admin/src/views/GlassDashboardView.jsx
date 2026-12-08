/**
 * GLASS DASHBOARD — owner / staff home screen in the frosted-glass style.
 * Every number is real (GET /admin/dashboard/summary and /admin/analytics/overview),
 * limited to the caller's branch and to the modules their role can view.
 * Teachers keep their own home screen (TeacherHomeView).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowUpRight, ArrowDownRight, Plus, History, CalendarDays, Users, Briefcase, IndianRupee,
  Activity, ClipboardCheck, CreditCard, Megaphone, Headphones, Download, UploadCloud,
  MapPin, Table2, LineChart, RefreshCw, AlertTriangle, GraduationCap
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { dashboardModel } from '../models/dashboardModel';
import { apiFetch } from '../models/apiClient';
import { realtimeAdminService } from '../services/realtimeAdminService';
import { TAB_MODULES } from '../config/tabAccess';
import {
  Odometer, Sparkline, ProgressRing, StudentAvatar, initials, inr, inrShort, rise, EASE, smoothPath
} from '../components/glass/GlassKit';

// Categorical colours (validated: light + dark, CVD-safe); "Other" is neutral
const CAT = ['#E0503A', '#009180', '#8A4FB0', '#C98418', '#3B6CC2'];
const OTHER = '#9C8C84';
const SERIES = { collected: '#E0503A', expenses: '#009180' };

const WEEK_LETTERS = { Mon: 'M', Tue: 'T', Wed: 'W', Thu: 'T', Fri: 'F', Sat: 'S', Sun: 'S' };
const WEEKDAY_NAMES = { Sun: 'Sunday', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday' };

const istHour = () => Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' })) % 24;
const istNowHM = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' });
const dateOf = (key) => new Date(`${key}T12:00:00Z`);
const isoWeek = (key) => {
  const d = dateOf(key);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const first = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d - first) / 864e5 - 3 + ((first.getUTCDay() + 6) % 7)) / 7);
};
const niceMax = (v) => {
  if (!v || v <= 0) return 1000;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
};
const monthShort = (key) => new Date(`${key}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
const monthLong = (key) => new Date(`${key}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/* ------------------------------------------------------------------ */
/* Small shared bits                                                   */
/* ------------------------------------------------------------------ */
function ChangeBadge({ value, unit = '%', onCoral = false }) {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  const up = value >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  const cls = onCoral
    ? 'bg-white text-[var(--a1d)]'
    : up ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/15 text-red-700 dark:text-red-300';
  return (
    <span className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-bold ${cls}`} title={up ? 'Up from the week before' : 'Down from the week before'}>
      <Icon className="w-3 h-3" strokeWidth={2.6} />
      {Math.abs(value)}{unit}
    </span>
  );
}

function GlassCard({ className = '', children, i = 0, coral = false, ...rest }) {
  return (
    <motion.section
      variants={rise}
      initial="hidden"
      animate="show"
      custom={i}
      className={`${coral ? 'cg-coral' : 'cg-glass-strong'} rounded-[28px] ${className}`}
      {...rest}
    >
      {children}
    </motion.section>
  );
}

function PillButton({ children, onClick, dark = false, light = false, outline = false, icon: Icon, className = '' }) {
  const base = 'inline-flex items-center gap-1.5 h-10 px-4 rounded-full text-[13px] font-semibold cursor-pointer select-none transition-shadow';
  const tone = dark
    ? 'bg-[#1d1714] text-white shadow-[0_10px_24px_-12px_rgba(29,23,20,0.8)] hover:shadow-[0_14px_30px_-12px_rgba(29,23,20,0.9)] dark:bg-white dark:text-[#1d1714]'
    : outline
      ? 'border border-white/70 text-white hover:bg-white/10'
      : light
        ? 'bg-white text-[#1d1714] shadow-[0_10px_24px_-14px_rgba(80,20,10,0.8)]'
        : 'bg-white/55 dark:bg-white/10 border border-white/70 dark:border-white/10 cg-ink hover:bg-white/75';
  return (
    <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.96 }} transition={{ type: 'spring', stiffness: 400, damping: 22 }} onClick={onClick} className={`${base} ${tone} ${className}`}>
      {Icon && <Icon className="w-4 h-4" />}
      {children}
    </motion.button>
  );
}

/* ------------------------------------------------------------------ */
/* HERO (coral) with ring and orbiting student avatars                 */
/* ------------------------------------------------------------------ */
function OrbitAvatars({ students = [], radius = 118 }) {
  const reduce = useReducedMotion();
  const list = students.slice(0, 6);
  if (!list.length) return null;
  return (
    <motion.div
      className="absolute inset-0 pointer-events-none"
      animate={reduce ? undefined : { rotate: 360 }}
      transition={{ duration: 90, ease: 'linear', repeat: Infinity }}
    >
      {list.map((s, i) => {
        const a = (i / list.length) * Math.PI * 2 - Math.PI / 2 + 0.35;
        const x = Math.cos(a) * radius;
        const y = Math.sin(a) * radius;
        return (
          <div key={s._id} className="absolute left-1/2 top-1/2" style={{ transform: `translate(calc(${x}px - 50%), calc(${y}px - 50%))` }}>
            <motion.div
              initial={reduce ? false : { scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 320, damping: 16, delay: 0.7 + i * 0.12 }}
            >
              <motion.div animate={reduce ? undefined : { rotate: -360 }} transition={{ duration: 90, ease: 'linear', repeat: Infinity }}>
                <StudentAvatar student={s} size={42} index={i} />
              </motion.div>
            </motion.div>
          </div>
        );
      })}
    </motion.div>
  );
}

function Hero({ data, go, allowed, wide }) {
  const m = data.money;
  const ad = data.admissions;
  const at = data.attendance;
  const ld = data.leads;
  const sc = data.schedule;
  const tr = data.trends || {};
  const good = m ? m.monthCollected >= (tr.prevMonthToDate || 0) : true;
  const classesToday = sc?.total ?? at?.batchesToday ?? 0;

  const ring = at && at.rate !== null && at.rate !== undefined
    ? { value: at.rate, label: 'present today' }
    : ld ? { value: Math.round(ld.conversion), label: 'leads converted' } : { value: 0, label: 'no data yet' };

  const lines = [];
  if (at && at.rate !== null) lines.push(`${at.rate}% of students are present today`);
  if (m) lines.push(`${inrShort(m.monthCollected)} collected this month`);
  if (ad?.pendingApproval) lines.push(`${ad.pendingApproval} admission${ad.pendingApproval > 1 ? 's are' : ' is'} waiting for approval`);
  const sub = lines.length ? `${lines.slice(0, 2).join(' and ')}${lines[2] ? `, ${lines[2]}` : ''}.` : 'Your numbers will show here as soon as records come in.';

  const stats = [
    ad && { v: String(ad.month), l: 'admissions this month' },
    { v: String(classesToday), l: 'classes today' },
    ld ? { v: `${Math.round(ld.conversion)}%`, l: 'leads converted' } : data.students && { v: String(data.students.total), l: 'students' }
  ].filter(Boolean);

  return (
    <GlassCard coral i={1} className={`relative overflow-hidden p-6 sm:p-7 ${wide ? 'xl:col-span-12' : 'xl:col-span-8'}`}>
      {/* soft light inside the card */}
      <div className="absolute -top-24 -left-16 w-80 h-80 rounded-full bg-white/15 blur-3xl pointer-events-none" />
      <div className="absolute -bottom-28 right-24 w-72 h-72 rounded-full bg-white/15 blur-3xl pointer-events-none" />

      <div className="relative flex flex-col md:flex-row md:items-center gap-6">
        <div className="flex-1 min-w-0">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-white/25 text-[12px] font-semibold">
            <span className="relative flex w-2 h-2">
              <span className="absolute inline-flex w-full h-full rounded-full bg-white opacity-70 animate-ping" />
              <span className="relative inline-flex w-2 h-2 rounded-full bg-white" />
            </span>
            Week {isoWeek(data.today)} · {classesToday} {classesToday === 1 ? 'class' : 'classes'} today
          </div>

          <h2 className="mt-4 text-[30px] sm:text-[38px] leading-[1.08] font-semibold tracking-tight">
            {good ? 'Your institute is on a ' : "Let's pick up the "}
            <span className="relative inline-block px-1">
              <motion.span
                className="absolute left-0 right-0 bottom-1 h-[38%] rounded-md bg-white/25"
                initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} style={{ originX: 0 }}
                transition={{ duration: 0.8, ease: EASE, delay: 0.9 }}
              />
              <span className="relative cg-serif text-[1.18em]">{good ? 'roll' : 'pace'}</span>
            </span>
            {' this week'}
          </h2>
          <p className="mt-3 text-[14px] text-white/85 max-w-xl leading-relaxed">{sub}</p>

          <div className="mt-5 flex items-stretch gap-5 sm:gap-7">
            {stats.map((s, i) => (
              <div key={s.l} className={`flex flex-col ${i ? 'pl-5 sm:pl-7 border-l border-white/30' : 'pl-3 border-l border-white/30'}`}>
                <span className="text-[24px] font-semibold leading-none"><Odometer value={s.v} delay={0.4 + i * 0.1} /></span>
                <span className="mt-1.5 text-[11.5px] text-white/75">{s.l}</span>
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap gap-2.5">
            {allowed('finance-payments') ? (
              <PillButton light onClick={() => go('finance-payments')}>View fees <ArrowUpRight className="w-4 h-4" /></PillButton>
            ) : allowed('crm-students') && (
              <PillButton light onClick={() => go('crm-students')}>View students <ArrowUpRight className="w-4 h-4" /></PillButton>
            )}
            {allowed('crm-admissions') && <PillButton outline icon={Plus} onClick={() => go('crm-admissions')}>Add admission</PillButton>}
          </div>
        </div>

        <div className="relative shrink-0 mx-auto md:mx-0 w-[280px] h-[280px] flex items-center justify-center">
          <OrbitAvatars students={data.recentStudents || []} />
          <ProgressRing percent={ring.value} size={176} stroke={10}>
            <span className="text-[38px] font-semibold leading-none"><Odometer value={`${ring.value}%`} delay={0.5} /></span>
            <span className="mt-1 text-[12px] text-white/80">{ring.label}</span>
          </ProgressRing>
        </div>
      </div>
    </GlassCard>
  );
}

/* ------------------------------------------------------------------ */
/* CALENDAR: week strip + classes of the picked day                    */
/* ------------------------------------------------------------------ */
function CalendarCard({ sc, today, go, allowed }) {
  const [picked, setPicked] = useState(today);
  useEffect(() => { setPicked(today); }, [today]);
  const week = sc.week || [];
  const day = week.find((d) => d.date === picked) || { date: picked, day: Object.keys(WEEKDAY_NAMES)[dateOf(picked).getUTCDay()] };
  const isToday = picked === today;
  const now = istNowHM();
  const rows = (sc.batches || []).filter((b) => (b.days || []).includes(day.day));
  const nextId = isToday ? rows.find((b) => b.startTime > now)?._id : null;
  const status = (b) => {
    if (!isToday) return null;
    if (b.startTime <= now && now < (b.endTime || '23:59')) return { t: 'Live', c: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' };
    if (String(b._id) === String(nextId)) return { t: 'Next', c: 'bg-blue-500/15 text-blue-700 dark:text-blue-300' };
    if (b.marked) return { t: 'Marked', c: 'bg-black/5 dark:bg-white/10 cg-ink-2' };
    return null;
  };
  const bar = ['#E0503A', '#C98418', '#009180', '#3B6CC2', '#8A4FB0'];

  return (
    <GlassCard i={2} className="xl:col-span-4 p-5 flex flex-col xl:min-h-[360px]">
      <div className="flex items-start gap-3">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={picked}
            initial={{ opacity: 0, y: 12, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -12, filter: 'blur(6px)' }}
            transition={{ duration: 0.35, ease: EASE }}
            className="text-[52px] leading-[0.9] font-semibold tracking-tight cg-accent-text tabular-nums"
          >
            {picked.slice(8, 10)}
          </motion.div>
        </AnimatePresence>
        <div className="flex-1 min-w-0 pt-1">
          <div className="text-[17px] font-semibold cg-ink">{WEEKDAY_NAMES[day.day]}</div>
          <div className="text-[12.5px] cg-ink-2">{monthLong(picked.slice(0, 7))} · {rows.length} {rows.length === 1 ? 'class' : 'classes'}</div>
        </div>
        {allowed('academic-batches') && (
          <motion.button whileHover={{ scale: 1.08 }} whileTap={{ scale: 0.94 }} onClick={() => go('academic-batches')} className="w-10 h-10 rounded-full bg-white/70 dark:bg-white/10 flex items-center justify-center cg-ink cursor-pointer shadow-sm" aria-label="Open batches" title="Open batches">
            <CalendarDays className="w-[18px] h-[18px]" />
          </motion.button>
        )}
      </div>

      <LayoutGroup id="cal">
        <div className="mt-4 grid grid-cols-7 gap-1 p-1.5 rounded-[20px] bg-white/45 dark:bg-white/5 border border-white/60 dark:border-white/10">
          {week.map((d) => {
            const on = d.date === picked;
            return (
              <button key={d.date} onClick={() => setPicked(d.date)} className="relative h-[58px] rounded-2xl flex flex-col items-center justify-center cursor-pointer" aria-pressed={on} aria-label={`${WEEKDAY_NAMES[d.day]} ${Number(d.date.slice(8))}, ${d.count} classes`}>
                {on && <motion.span layoutId="cal-day" className="absolute inset-0 rounded-2xl cg-coral" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
                <span className={`relative text-[10.5px] font-semibold ${on ? 'text-white/85' : 'cg-ink-2'}`}>{WEEK_LETTERS[d.day]}</span>
                <span className={`relative text-[15px] font-semibold tabular-nums ${on ? 'text-white' : 'cg-ink'}`}>{Number(d.date.slice(8))}</span>
                <span className={`relative mt-0.5 w-1 h-1 rounded-full ${d.count ? (on ? 'bg-white' : 'bg-blue-500') : 'bg-transparent'} ${d.date === today && !on ? 'ring-2 ring-blue-500/40' : ''}`} />
              </button>
            );
          })}
        </div>
      </LayoutGroup>

      <div className="mt-3 xl:flex-1 min-h-0 overflow-y-auto pr-1 -mr-1 flex flex-col gap-2 max-h-[190px]">
        <AnimatePresence mode="popLayout" initial={false}>
          {rows.length === 0 && (
            <motion.div key={`none-${picked}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center justify-center text-[13px] cg-ink-2 py-6">
              No classes on this day
            </motion.div>
          )}
          {rows.map((b, i) => {
            const st = status(b);
            return (
              <motion.button
                layout
                key={`${picked}-${b._id}`}
                initial={{ opacity: 0, x: 16, filter: 'blur(6px)' }}
                animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, x: -12, filter: 'blur(6px)' }}
                transition={{ duration: 0.35, ease: EASE, delay: i * 0.05 }}
                whileHover={{ x: 3 }}
                onClick={() => allowed('academic-attendance') && go('academic-attendance')}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl bg-white/55 dark:bg-white/5 border border-white/60 dark:border-white/10 text-left cursor-pointer"
              >
                <span className="text-[12.5px] font-semibold cg-ink tabular-nums w-11 shrink-0">{b.startTime}</span>
                <span className="w-[3px] self-stretch rounded-full" style={{ background: bar[i % bar.length] }} />
                <span className="flex-1 min-w-0">
                  <span className="block text-[13px] font-semibold cg-ink truncate">{b.name}</span>
                  <span className="flex items-center gap-1 text-[11.5px] cg-ink-2 truncate">
                    <MapPin className="w-3 h-3 shrink-0" />{[b.teacherName, `${b.students} students`].filter(Boolean).join(' · ')}
                  </span>
                </span>
                {st && <span className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full shrink-0 ${st.c}`}>{st.t}</span>}
              </motion.button>
            );
          })}
        </AnimatePresence>
      </div>
    </GlassCard>
  );
}

/* ------------------------------------------------------------------ */
/* STAT CARD                                                           */
/* ------------------------------------------------------------------ */
function StatCard({ i, icon: Icon, value, label, sub, change, unit, series, coral, onClick, seriesLabel }) {
  return (
    <GlassCard
      i={i}
      coral={coral}
      className="relative p-5 flex flex-col min-h-[178px] cursor-pointer overflow-hidden"
      whileHover={{ y: -4, transition: { type: 'spring', stiffness: 300, damping: 20 } }}
      whileTap={{ scale: 0.985 }}
      onClick={onClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter') onClick?.(); }}
    >
      <div className="flex items-start justify-between">
        <span className={`w-10 h-10 rounded-full flex items-center justify-center ${coral ? 'bg-white/20' : 'bg-white/80 dark:bg-white/10 shadow-sm'}`}>
          <Icon className={`w-[18px] h-[18px] ${coral ? 'text-white' : 'cg-ink'}`} />
        </span>
        <ChangeBadge value={change} unit={unit} onCoral={coral} />
      </div>
      <div className={`mt-4 text-[32px] font-semibold tracking-tight leading-none ${coral ? 'text-white' : 'cg-ink'}`}>
        <Odometer value={value} delay={0.25 + i * 0.08} />
      </div>
      <div className="mt-auto pt-3 flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className={`text-[13px] font-semibold truncate ${coral ? 'text-white' : 'cg-ink'}`}>{label}</div>
          <div className={`text-[11.5px] truncate ${coral ? 'text-white/80' : 'cg-ink-2'}`}>{sub}</div>
        </div>
        {series && <Sparkline data={series} color={coral ? '#ffffff' : 'var(--a1d)'} delay={0.5 + i * 0.08} label={seriesLabel} />}
      </div>
    </GlassCard>
  );
}

/* ------------------------------------------------------------------ */
/* REVENUE CHART (collected vs expenses) + DONUT (by course)           */
/* ------------------------------------------------------------------ */
function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    if (!ref.current) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function RevenueChart({ rev, months, setMonths, loading, go, allowed }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const [table, setTable] = useState(false);
  const reduce = useReducedMotion();
  const H = 250;
  const pad = { l: 52, r: 14, t: 14, b: 30 };
  const rows = rev?.monthly || [];
  const max = niceMax(Math.max(1, ...rows.map((r) => Math.max(r.collected, r.expenses))));
  const iw = width - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const x = (i) => pad.l + (rows.length > 1 ? (i / (rows.length - 1)) * iw : iw / 2);
  const y = (v) => pad.t + ih - (v / max) * ih;
  const pts = (k) => rows.map((r, i) => [x(i), y(r[k])]);
  const area = (k) => {
    const p = pts(k);
    if (!p.length) return '';
    return `${smoothPath(p)} L${p[p.length - 1][0]},${pad.t + ih} L${p[0][0]},${pad.t + ih} Z`;
  };
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const onMove = (e) => {
    if (!rows.length) return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const i = Math.round(((px - pad.l) / Math.max(iw, 1)) * (rows.length - 1));
    setHover(Math.max(0, Math.min(rows.length - 1, i)));
  };
  const net = rev ? rev.collected - rev.expenses : 0;
  const h = hover !== null ? rows[hover] : null;

  return (
    <GlassCard i={9} className="xl:col-span-8 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-[17px] font-semibold cg-ink">Revenue</h3>
          <p className="text-[12.5px] cg-ink-2">
            {rev ? `${inrShort(net)} net from ${rev.receipts} receipts in the last ${months} months` : 'Loading…'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <LayoutGroup id="rev-tabs">
            <div className="flex p-1 rounded-full bg-white/55 dark:bg-white/10 border border-white/70 dark:border-white/10" role="tablist" aria-label="Time range">
              {[3, 6, 12].map((n) => (
                <button key={n} role="tab" aria-selected={months === n} onClick={() => setMonths(n)} className={`relative h-8 px-3.5 rounded-full text-[12.5px] font-semibold cursor-pointer ${months === n ? 'text-white dark:text-[#1d1714]' : 'cg-ink-2'}`}>
                  {months === n && <motion.span layoutId="rev-tab" className="absolute inset-0 rounded-full bg-[#1d1714] dark:bg-white" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
                  <span className="relative">{n} months</span>
                </button>
              ))}
            </div>
          </LayoutGroup>
          <button onClick={() => setTable((t) => !t)} className="w-10 h-10 rounded-full bg-white/55 dark:bg-white/10 border border-white/70 dark:border-white/10 flex items-center justify-center cg-ink cursor-pointer" aria-label={table ? 'Show chart' : 'Show table'} title={table ? 'Show chart' : 'Show table'}>
            {table ? <LineChart className="w-4 h-4" /> : <Table2 className="w-4 h-4" />}
          </button>
          {allowed('finance-payments') && <PillButton dark icon={Plus} onClick={() => go('finance-payments')}>Record payment</PillButton>}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-4 text-[12px] cg-ink-2">
        <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: SERIES.collected }} />Collected</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: SERIES.expenses }} />Expenses</span>
        {loading && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
      </div>

      <div ref={ref} className="relative mt-2">
        {table ? (
          <div className="overflow-x-auto rounded-2xl border border-white/60 dark:border-white/10">
            <table className="w-full text-[12.5px] cg-ink">
              <thead><tr className="text-left cg-ink-2 bg-white/40 dark:bg-white/5"><th className="px-3 py-2 font-semibold">Month</th><th className="px-3 py-2 font-semibold text-right">Collected</th><th className="px-3 py-2 font-semibold text-right">Expenses</th><th className="px-3 py-2 font-semibold text-right">Net</th><th className="px-3 py-2 font-semibold text-right">Receipts</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.month} className="border-t border-white/50 dark:border-white/10"><td className="px-3 py-2">{monthLong(r.month)}</td><td className="px-3 py-2 text-right tabular-nums">{inr(r.collected)}</td><td className="px-3 py-2 text-right tabular-nums">{inr(r.expenses)}</td><td className="px-3 py-2 text-right tabular-nums">{inr(r.collected - r.expenses)}</td><td className="px-3 py-2 text-right tabular-nums">{r.receipts}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            <svg width={width} height={H} onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img" aria-label={`Collected and expenses for the last ${months} months`} className="block">
              <defs>
                <linearGradient id="g-col" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={SERIES.collected} stopOpacity="0.32" /><stop offset="100%" stopColor={SERIES.collected} stopOpacity="0" /></linearGradient>
                <linearGradient id="g-exp" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={SERIES.expenses} stopOpacity="0.14" /><stop offset="100%" stopColor={SERIES.expenses} stopOpacity="0" /></linearGradient>
              </defs>
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} stroke="currentColor" className="text-black/[0.07] dark:text-white/10" strokeDasharray={t ? '3 5' : undefined} />
                  <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" className="fill-slate-500 dark:fill-slate-400" fontSize="10.5">{inrShort(t)}</text>
                </g>
              ))}
              {rows.map((r, i) => (
                <text key={r.month} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" className={hover === i ? 'fill-slate-900 dark:fill-white font-semibold' : 'fill-slate-500 dark:fill-slate-400'}>{monthShort(r.month)}</text>
              ))}
              <g key={`lines-${months}-${rows.length}`}>
                <motion.path d={area('collected')} fill="url(#g-col)" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.4 }} />
                <motion.path d={area('expenses')} fill="url(#g-exp)" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.5 }} />
                <motion.path d={smoothPath(pts('expenses'))} fill="none" stroke={SERIES.expenses} strokeWidth="2" strokeLinecap="round" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, ease: EASE, delay: 0.15 }} />
                <motion.path d={smoothPath(pts('collected'))} fill="none" stroke={SERIES.collected} strokeWidth="2" strokeLinecap="round" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, ease: EASE }} />
              </g>
              {h && (
                <g pointerEvents="none">
                  <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="currentColor" className="text-black/25 dark:text-white/30" />
                  <circle cx={x(hover)} cy={y(h.expenses)} r="5" fill={SERIES.expenses} stroke="#fff" strokeWidth="2" />
                  <circle cx={x(hover)} cy={y(h.collected)} r="5" fill={SERIES.collected} stroke="#fff" strokeWidth="2" />
                </g>
              )}
            </svg>
            <AnimatePresence>
              {h && (
                <motion.div
                  initial={{ opacity: 0, y: 6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1, left: Math.min(Math.max(x(hover) - 90, 0), width - 180) }}
                  exit={{ opacity: 0, y: 4 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                  className="absolute top-0 w-[180px] pointer-events-none cg-glass-strong rounded-2xl px-3 py-2.5 text-[12px]"
                >
                  <div className="font-semibold cg-ink mb-1">{monthLong(h.month)}</div>
                  <div className="flex justify-between cg-ink-2"><span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: SERIES.collected }} />Collected</span><span className="cg-ink font-semibold tabular-nums">{inr(h.collected)}</span></div>
                  <div className="flex justify-between cg-ink-2"><span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: SERIES.expenses }} />Expenses</span><span className="cg-ink font-semibold tabular-nums">{inr(h.expenses)}</span></div>
                  <div className="flex justify-between cg-ink-2 border-t border-black/5 dark:border-white/10 mt-1 pt-1"><span>Net</span><span className="cg-ink font-semibold tabular-nums">{inr(h.collected - h.expenses)}</span></div>
                </motion.div>
              )}
            </AnimatePresence>
          </>
        )}
      </div>
    </GlassCard>
  );
}

function CourseDonut({ rev, months }) {
  const [hi, setHi] = useState(null);
  const reduce = useReducedMotion();
  const raw = (rev?.byCourse || []).filter((c) => c.amount > 0);
  const top = raw.slice(0, 5);
  const rest = raw.slice(5).reduce((s, c) => s + c.amount, 0);
  const parts = [...top.map((c, i) => ({ name: c.course, amount: c.amount, color: CAT[i] })), ...(rest > 0 ? [{ name: 'Other', amount: rest, color: OTHER }] : [])];
  const total = parts.reduce((s, p) => s + p.amount, 0);
  const R = 70;
  const C = 2 * Math.PI * R;
  const gap = parts.length > 1 ? 3 : 0;
  let acc = 0;
  const segs = parts.map((p) => {
    const len = total ? (p.amount / total) * C : 0;
    const seg = { ...p, offset: acc, len: Math.max(len - gap, 0.5) };
    acc += len;
    return seg;
  });
  const focus = hi !== null ? segs[hi] : null;

  return (
    <GlassCard i={10} className="xl:col-span-4 p-5 sm:p-6 flex flex-col">
      <h3 className="text-[17px] font-semibold cg-ink">Revenue by course</h3>
      <p className="text-[12.5px] cg-ink-2">Last {months} months · point at a slice</p>
      {total === 0 ? (
        <div className="flex-1 flex items-center justify-center text-[13px] cg-ink-2 py-10">No fees collected in this period</div>
      ) : (
        <>
          <div className="relative mx-auto my-4 w-[190px] h-[190px]">
            <svg viewBox="0 0 190 190" className="w-full h-full -rotate-90" role="img" aria-label="Revenue split by course">
              <circle cx="95" cy="95" r={R} fill="none" stroke="currentColor" strokeWidth="18" className="text-white/40 dark:text-white/5" />
              {segs.map((s, i) => (
                <motion.circle
                  key={`${s.name}-${months}`}
                  cx="95" cy="95" r={R} fill="none" stroke={s.color} strokeLinecap="butt"
                  strokeDasharray={`${s.len} ${C}`}
                  strokeDashoffset={-s.offset}
                  initial={reduce ? false : { opacity: 0, strokeWidth: 18 }}
                  animate={{ opacity: hi === null || hi === i ? 1 : 0.35, strokeWidth: hi === i ? 24 : 18 }}
                  transition={{ duration: 0.5, delay: reduce ? 0 : 0.3 + i * 0.08 }}
                  onMouseEnter={() => setHi(i)}
                  onMouseLeave={() => setHi(null)}
                  className="cursor-pointer"
                >
                  <title>{`${s.name}: ${inr(s.amount)} (${Math.round((s.amount / total) * 100)}%)`}</title>
                </motion.circle>
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-8 pointer-events-none">
              <AnimatePresence mode="wait">
                <motion.div key={focus ? focus.name : 'all'} initial={{ opacity: 0, y: 6, filter: 'blur(4px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -6, filter: 'blur(4px)' }} transition={{ duration: 0.2 }}>
                  <div className="text-[24px] font-semibold cg-ink leading-tight">{inrShort(focus ? focus.amount : total)}</div>
                  <div className="text-[11.5px] cg-ink-2 truncate max-w-[110px]">{focus ? focus.name : 'collected'}</div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            {segs.map((s, i) => (
              <button key={s.name} onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)} onFocus={() => setHi(i)} onBlur={() => setHi(null)} className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-left text-[12.5px] transition-colors ${hi === i ? 'bg-white/60 dark:bg-white/10' : ''}`}>
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: s.color }} />
                <span className="flex-1 truncate cg-ink">{s.name}</span>
                <span className="font-semibold cg-ink tabular-nums">{inrShort(s.amount)}</span>
                <span className="w-9 text-right cg-ink-2 tabular-nums">{Math.round((s.amount / total) * 100)}%</span>
              </button>
            ))}
          </div>
        </>
      )}
    </GlassCard>
  );
}

/* ------------------------------------------------------------------ */
/* Skeleton while loading                                              */
/* ------------------------------------------------------------------ */
function Skeleton() {
  const block = 'cg-glass-strong rounded-[28px] animate-pulse';
  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      <div className={`${block} h-[340px] xl:col-span-8`} />
      <div className={`${block} h-[340px] xl:col-span-4`} />
      {[0, 1, 2, 3].map((i) => <div key={i} className={`${block} h-[178px] xl:col-span-3`} />)}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* VIEW                                                                */
/* ------------------------------------------------------------------ */
export default function GlassDashboardView({ onNavigate }) {
  const { user, can } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [months, setMonths] = useState(6);
  const [rev, setRev] = useState(null);
  const [revLoading, setRevLoading] = useState(false);
  const canFinance = can('finance', 'view');
  const monthsRef = useRef(months);
  monthsRef.current = months;

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setData(await dashboardModel.summary());
      setError('');
    } catch (e) {
      setError(e.message || 'Could not load the dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadRevenue = useCallback(async (n) => {
    if (!canFinance) return;
    setRevLoading(true);
    try {
      const res = await apiFetch(`/admin/analytics/overview?months=${n}`);
      const j = await res.json().catch(() => ({}));
      if (res.ok && j.success !== false) setRev(j.data?.revenue || null);
    } catch { /* chart shows "Loading…" */ } finally {
      setRevLoading(false);
    }
  }, [canFinance]);

  useEffect(() => { loadRevenue(months); }, [months, loadRevenue]);

  useEffect(() => {
    load();
    // Reload on related changes (debounced)
    const RELATED = ['finance_updated', 'admissions_updated', 'students_updated', 'attendance', 'leads_updated', 'enrollments_updated', 'batches_updated'];
    let timer = null;
    const off = realtimeAdminService.subscribe('all', (ev) => {
      if (ev?.type && !RELATED.includes(ev.type)) return;
      clearTimeout(timer);
      timer = setTimeout(() => { load(); loadRevenue(monthsRef.current); }, 800);
    });
    return () => { clearTimeout(timer); off(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const go = (tab) => onNavigate && onNavigate(tab);
  const allowed = (tab) => !TAB_MODULES[tab] || can(TAB_MODULES[tab], 'view');

  const hour = istHour();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = user?.access?.isOwner ? (user?.name?.split(' ')[0] || 'Admin') : (user?.name?.split(' ')[0] || 'there');

  const attention = useMemo(() => {
    if (!data) return 0;
    const notMarked = (data.schedule?.today || []).filter((b) => !b.marked && b.startTime <= istNowHM()).length;
    return (data.admissions?.pendingApproval || 0) + (data.money?.overdueCount || 0)
      + (data.attendance?.pendingAudit || 0) + notMarked + (data.attendance?.low?.length || 0);
  }, [data]);

  const m = data?.money;
  const st = data?.students;
  const at = data?.attendance;
  const ld = data?.leads;
  const tr = data?.trends || {};
  const sc = data?.schedule;

  const cards = data ? [
    st && {
      icon: Users, value: String((st.byStatus.active || 0) + (st.byStatus.admitted || 0)), label: 'Active students',
      sub: `${tr.students?.week ?? 0} joined this week`, change: tr.students?.change, unit: '%',
      series: tr.students?.series, seriesLabel: 'New students, last 7 days', tab: 'crm-students'
    },
    ld && {
      icon: Briefcase, value: String(ld.total - (ld.byStatus.Enrolled || 0)), label: 'Open leads',
      sub: `${ld.today} new today · ${ld.conversion}% converted`, change: tr.leads?.change, unit: '%',
      series: tr.leads?.series, seriesLabel: 'New leads, last 7 days', tab: 'leads'
    },
    m && {
      icon: IndianRupee, value: inr(m.monthCollected), label: 'Revenue this month', coral: true,
      sub: `vs ${inrShort(tr.prevMonthToDate || 0)} same days last month`,
      change: tr.prevMonthToDate !== undefined ? (tr.prevMonthToDate ? Math.round(((m.monthCollected - tr.prevMonthToDate) / tr.prevMonthToDate) * 1000) / 10 : (m.monthCollected ? 100 : 0)) : null,
      unit: '%', series: (m.last7 || []).map((d) => d.amount), seriesLabel: 'Fees collected, last 7 days', tab: 'finance-payments'
    },
    at && {
      icon: Activity, value: at.rate === null ? '0%' : `${at.rate}%`, label: 'Attendance today',
      sub: at.batchesToday ? `${at.present + at.late}/${at.expected} present · ${at.notMarked} not marked` : 'No class scheduled today',
      change: tr.attendance?.change, unit: ' pts', series: tr.attendance?.series, seriesLabel: 'Attendance %, last 7 days', tab: 'academic-attendance'
    }
  ].filter(Boolean) : [];

  const quick = data ? [
    { id: 'crm-admissions', icon: ClipboardCheck, title: 'Review admissions', sub: `${data.admissions?.pendingApproval || 0} waiting` },
    { id: 'finance-payments', icon: CreditCard, title: 'Collect fees', sub: m ? `${m.overdueCount} overdue · ${inrShort(m.overdue)}` : 'Fees & payments' },
    { id: 'crm-broadcast', icon: Megaphone, title: 'New announcement', sub: 'WhatsApp to leads or students' },
    { id: 'crm-communication', icon: Headphones, title: 'Answer students', sub: 'Student chat inbox' },
    { id: 'analytics-reports', icon: Download, title: 'Download a report', sub: 'Fees, admissions, attendance' },
    { id: 'system-backup', icon: UploadCloud, title: 'Back up now', sub: 'Download a database copy' }
  ].filter((q) => allowed(q.id)) : [];

  const cols = { 1: 'xl:col-span-12', 2: 'xl:col-span-6', 3: 'xl:col-span-4', 4: 'xl:col-span-3' }[cards.length] || 'xl:col-span-3';

  return (
    <div className="pb-4">
      {/* Greeting */}
      <motion.div variants={rise} initial="hidden" animate="show" custom={0} className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-5">
        <div>
          <h1 className="text-[28px] sm:text-[34px] font-semibold tracking-tight cg-ink leading-tight">{greet}, {firstName}</h1>
          <p className="text-[13px] cg-ink-2 mt-1">
            {data ? dateOf(data.today).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }) : '…'}
            {data && ` · ${attention ? `${attention} ${attention === 1 ? 'thing needs' : 'things need'} your attention` : 'all clear for now'}`}
            {!data && ''}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <motion.button whileHover={{ rotate: 90 }} whileTap={{ scale: 0.9 }} onClick={() => { load(); loadRevenue(months); }} className="w-10 h-10 rounded-full bg-white/55 dark:bg-white/10 border border-white/70 dark:border-white/10 flex items-center justify-center cg-ink cursor-pointer" aria-label="Refresh" title="Refresh">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </motion.button>
          {allowed('system-audit')
            ? <PillButton icon={History} onClick={() => go('system-audit')}>Activity log</PillButton>
            : <PillButton icon={History} onClick={() => go('notifications')}>Notifications</PillButton>}
          {allowed('crm-admissions') && <PillButton dark icon={Plus} onClick={() => go('crm-admissions')}>New admission</PillButton>}
        </div>
      </motion.div>

      {error && (
        <div className="cg-glass-strong rounded-[22px] p-4 mb-4 flex items-center gap-3 text-[13px] text-red-700 dark:text-red-300">
          <AlertTriangle className="w-5 h-5 shrink-0" /> {error}
          <button onClick={load} className="ml-auto font-semibold underline cursor-pointer">Try again</button>
        </div>
      )}

      {!data ? (!error && <Skeleton />) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-4">
          <div className="sm:col-span-2 xl:col-span-12 grid grid-cols-1 xl:grid-cols-12 gap-4">
            <Hero data={data} go={go} allowed={allowed} wide={!sc} />
            {sc && <CalendarCard sc={sc} today={data.today} go={go} allowed={allowed} />}
          </div>

          {cards.map((c, i) => (
            <div key={c.label} className={cols}>
              <StatCard i={3 + i} {...c} onClick={() => go(c.tab)} />
            </div>
          ))}

          {quick.length > 0 && (
            <div className="sm:col-span-2 xl:col-span-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {quick.map((q, i) => {
                const Icon = q.icon;
                return (
                  <motion.button
                    key={q.id}
                    variants={rise} initial="hidden" animate="show" custom={6 + i * 0.5}
                    whileHover={{ y: -3, scale: 1.01 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => go(q.id)}
                    className="group cg-glass-strong rounded-[22px] px-4 py-3 flex items-center gap-3 text-left cursor-pointer"
                  >
                    <span className="w-10 h-10 rounded-full bg-white/80 dark:bg-white/10 shadow-sm flex items-center justify-center shrink-0 transition-colors group-hover:bg-blue-600">
                      <Icon className="w-[18px] h-[18px] cg-ink group-hover:text-white transition-colors" />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[13.5px] font-semibold cg-ink truncate">{q.title}</span>
                      <span className="block text-[11.5px] cg-ink-2 truncate">{q.sub}</span>
                    </span>
                    <ArrowUpRight className="w-4 h-4 cg-ink-2 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
                  </motion.button>
                );
              })}
            </div>
          )}

          {canFinance && (
            <div className="sm:col-span-2 xl:col-span-12 grid grid-cols-1 xl:grid-cols-12 gap-4">
              <RevenueChart rev={rev} months={months} setMonths={setMonths} loading={revLoading} go={go} allowed={allowed} />
              <CourseDonut rev={rev} months={months} />
            </div>
          )}

          {at?.low?.length > 0 && (
            <GlassCard i={11} className="sm:col-span-2 xl:col-span-12 p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3 mb-3">
                <div>
                  <h3 className="text-[17px] font-semibold cg-ink">Low attendance</h3>
                  <p className="text-[12.5px] cg-ink-2">Below 75% in the last 30 days</p>
                </div>
                {allowed('academic-attendance') && <PillButton onClick={() => go('academic-attendance')}>Open attendance <ArrowUpRight className="w-4 h-4" /></PillButton>}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {at.low.map((r, i) => (
                  <div key={`${r.studentRef}-${r.batch}`} className="flex items-center gap-3 px-3 py-2.5 rounded-2xl bg-white/55 dark:bg-white/5 border border-white/60 dark:border-white/10">
                    <span className="w-9 h-9 rounded-full bg-gradient-to-br from-amber-200 to-rose-400 text-white text-[12px] font-bold flex items-center justify-center shrink-0">{initials(r.name)}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[13px] font-semibold cg-ink truncate">{r.name}</span>
                      <span className="block text-[11.5px] cg-ink-2 truncate">{r.batch || r.studentId} · {r.absent} absent</span>
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-500/15 text-red-700 dark:text-red-300 inline-flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />{r.percent}%
                    </span>
                  </div>
                ))}
              </div>
            </GlassCard>
          )}

          {!cards.length && !sc && (
            <GlassCard i={3} className="sm:col-span-2 xl:col-span-12 p-6 text-center text-[13px] cg-ink-2">
              <GraduationCap className="w-6 h-6 mx-auto mb-2" />
              Your role does not include dashboard numbers. Use the menu to open your screens.
            </GlassCard>
          )}
        </div>
      )}
    </div>
  );
}
