/**
 * Analytics & reports, all from the portal records:
 *   GET /api/admin/analytics/overview?months=N   (blocks by module right + branch)
 *   GET /api/admin/reports, /api/admin/reports/:key?from=&to=
 * No sample data: an empty branch shows empty charts.
 * Chart colours: warm glass pair, validated light + dark (coral #E0503A / teal #009180,
 * dark steps #F06A50 / #2BB3A0). Single-series charts use coral only and need no legend.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  FileSpreadsheet, Download, Search, X, Loader2, AlertCircle, RefreshCw,
  IndianRupee, TrendingUp, GraduationCap, BarChart3, Table2, UserCheck2
} from 'lucide-react';
import { apiFetch } from '../models/apiClient';

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
const inr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
const num = (n) => (Number(n) || 0).toLocaleString('en-IN');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (ym) => { const [y, m] = String(ym).split('-'); return `${MONTHS[Number(m) - 1] || ''} ${String(y).slice(2)}`; };

async function getJson(path) {
  const res = await apiFetch(path);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) throw new Error(json.message || `Request failed (${res.status})`);
  return json.data;
}

/** CSV with Excel BOM; cells that start like a formula are prefixed so Excel shows them as text */
function exportToCsv(filename, columns, rows) {
  if (!rows.length) return;
  const cell = (v) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
    s = s.replace(/"/g, '""');
    return /[",\n\r]/.test(s) ? `"${s}"` : s;
  };
  const csv = [columns.map(cell).join(','), ...rows.map((r) => columns.map((c) => cell(r[c])).join(','))].join('\r\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function useOverview(months) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const load = async () => {
    setLoading(true);
    setError('');
    try { setData(await getJson(`/admin/analytics/overview?months=${months}`)); } catch (e) { setError(e.message); }
    setLoading(false);
  };
  useEffect(() => { load(); }, [months]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, loading, reload: load };
}

// ---------------------------------------------------------------------------
// building blocks
// ---------------------------------------------------------------------------
const SERIES = [
  { bar: 'bg-[#E0503A] dark:bg-[#F06A50]', dot: 'bg-[#E0503A] dark:bg-[#F06A50]' },
  { bar: 'bg-[#009180] dark:bg-[#2BB3A0]', dot: 'bg-[#009180] dark:bg-[#2BB3A0]' }
];

function Header({ icon: Icon, title, sub, months, setMonths, onReload, loading }) {
  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
      <div>
        <h1 className="text-xl font-black text-slate-900 dark:text-slate-100 tracking-tight flex items-center gap-2"><Icon className="w-5 h-5 text-blue-600" /> {title}</h1>
        <p className="text-xs font-semibold text-slate-500">{sub}</p>
      </div>
      {setMonths && (
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
            {[6, 12, 24].map((m) => (
              <button key={m} onClick={() => setMonths(m)}
                className={`px-3 py-1 rounded-lg text-xs font-extrabold cursor-pointer ${months === m ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs' : 'text-slate-500'}`}>
                {m} months
              </button>
            ))}
          </div>
          <button onClick={onReload} className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer" title="Refresh">
            <RefreshCw className={`w-4 h-4 text-slate-600 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, sub, tone = 'text-slate-900 dark:text-slate-100' }) {
  return (
    <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-2xs">
      <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">{label}</div>
      <div className={`text-2xl font-black mt-1 ${tone}`}>{value}</div>
      {sub && <div className="text-[11px] font-semibold text-slate-500 mt-0.5">{sub}</div>}
    </div>
  );
}

function Panel({ title, sub, children, right }) {
  return (
    <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">{title}</h3>
          {sub && <p className="text-[11px] font-semibold text-slate-500">{sub}</p>}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

/**
 * Vertical bars per month, one or two series on one axis (same unit).
 * Hover shows the month's values; "Table" shows the same numbers as a table.
 */
function ColumnChart({ rows, series, format = num, height = 180 }) {
  const [hover, setHover] = useState(null);
  const [asTable, setAsTable] = useState(false);
  const max = Math.max(1, ...rows.flatMap((r) => series.map((s) => Number(r[s.key]) || 0)));
  const ticks = [max, max / 2, 0];
  const empty = rows.every((r) => series.every((s) => !Number(r[s.key])));
  const step = rows.length > 12 ? 2 : 1;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        {series.length > 1 ? (
          <div className="flex items-center gap-4 text-[11px] font-bold text-slate-600 dark:text-slate-300">
            {series.map((s, i) => (
              <span key={s.key} className="flex items-center gap-1.5"><span className={`w-2.5 h-2.5 rounded-sm ${SERIES[i].dot}`} />{s.name}</span>
            ))}
          </div>
        ) : <span />}
        <button onClick={() => setAsTable((v) => !v)} className="text-[11px] font-bold text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 flex items-center gap-1 cursor-pointer">
          {asTable ? <><BarChart3 className="w-3.5 h-3.5" /> Chart</> : <><Table2 className="w-3.5 h-3.5" /> Table</>}
        </button>
      </div>

      {asTable ? (
        <div className="overflow-x-auto max-h-72">
          <table className="w-full text-xs">
            <thead><tr className="text-left text-[11px] font-extrabold text-slate-500 border-b border-slate-200 dark:border-slate-700">
              <th className="py-1.5 pr-3">Month</th>{series.map((s) => <th key={s.key} className="py-1.5 pr-3 text-right">{s.name}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((r) => (
                <tr key={r.month}><td className="py-1.5 pr-3 font-semibold text-slate-700 dark:text-slate-300">{monthLabel(r.month)}</td>
                  {series.map((s) => <td key={s.key} className="py-1.5 pr-3 text-right font-bold text-slate-900 dark:text-slate-100">{format(r[s.key])}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative pl-12">
          {/* recessive grid + axis labels */}
          {ticks.map((t, i) => (
            <div key={i} className="absolute left-0 right-0 flex items-center" style={{ top: `${(i / 2) * height}px` }}>
              <span className="w-11 text-right pr-1.5 text-[10px] font-semibold text-slate-400 -translate-y-1/2">{format(t)}</span>
              <div className={`flex-1 border-t ${i === 2 ? 'border-slate-300 dark:border-slate-600' : 'border-dashed border-slate-100 dark:border-slate-800'}`} />
            </div>
          ))}
          <div className="relative flex items-end gap-[2px]" style={{ height }}>
            {rows.map((r, idx) => (
              <div key={r.month} className="relative flex-1 h-full flex items-end justify-center gap-[2px] cursor-default"
                onMouseEnter={() => setHover(idx)} onMouseLeave={() => setHover(null)}>
                {hover === idx && <div className="absolute inset-y-0 -inset-x-px bg-slate-100/70 dark:bg-slate-800/60 rounded" />}
                {series.map((s, i) => {
                  const v = Number(r[s.key]) || 0;
                  return (
                    <div key={s.key} className={`relative w-full max-w-[22px] rounded-t-[4px] ${SERIES[i].bar}`}
                      style={{ height: v ? `${Math.max(2, (v / max) * height)}px` : 0 }} />
                  );
                })}
                {hover === idx && (
                  <div className={`absolute bottom-full mb-2 z-20 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-semibold shadow-lg whitespace-nowrap pointer-events-none ${idx > rows.length / 2 ? 'right-0' : 'left-0'}`}>
                    <div className="font-black mb-0.5">{monthLabel(r.month)}</div>
                    {series.map((s, i) => (
                      <div key={s.key} className="flex items-center gap-1.5"><span className={`w-2 h-2 rounded-sm ${SERIES[i].dot}`} />{s.name}: {format(r[s.key])}</div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="flex gap-[2px] mt-1.5">
            {rows.map((r, idx) => (
              <div key={r.month} className="flex-1 text-center text-[10px] font-semibold text-slate-400 truncate">{idx % step === 0 ? monthLabel(r.month) : ''}</div>
            ))}
          </div>
          {empty && <div className="absolute inset-0 flex items-center justify-center text-xs font-bold text-slate-400 pl-12">No records in this period</div>}
        </div>
      )}
    </div>
  );
}

/** Horizontal bars for a ranked breakdown (single hue). */
function HBars({ rows, format = num, empty = 'No records in this period' }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...rows.map((r) => Number(r.value) || 0));
  if (!rows.length) return <div className="text-xs font-semibold text-slate-400 py-4 text-center">{empty}</div>;
  return (
    <div className="space-y-2.5">
      {rows.map((r, i) => (
        <div key={`${r.label}-${i}`} className="text-xs" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
          <div className="flex items-center justify-between gap-3 mb-1">
            <span className="font-bold text-slate-700 dark:text-slate-300 truncate">{r.label}</span>
            <span className="font-black text-slate-900 dark:text-slate-100 shrink-0">{format(r.value)}{r.sub ? <span className="text-slate-400 font-semibold"> · {r.sub}</span> : null}</span>
          </div>
          <div className={`h-2 rounded-full ${hover === i ? 'bg-slate-200 dark:bg-slate-700' : 'bg-slate-100 dark:bg-slate-800'}`}>
            <div className={`h-2 rounded-full ${SERIES[0].bar}`} style={{ width: `${Math.max(2, (Number(r.value) / max) * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function SimpleTable({ columns, rows, empty = 'No records in this period' }) {
  if (!rows.length) return <div className="text-xs font-semibold text-slate-400 py-4 text-center">{empty}</div>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead><tr className="text-left text-[11px] font-extrabold text-slate-500 border-b border-slate-200 dark:border-slate-700">
          {columns.map((c) => <th key={c.key} className={`py-2 pr-3 ${c.right ? 'text-right' : ''}`}>{c.label}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((r, i) => (
            <tr key={i}>{columns.map((c) => (
              <td key={c.key} className={`py-2 pr-3 ${c.right ? 'text-right font-bold text-slate-900 dark:text-slate-100' : 'font-semibold text-slate-700 dark:text-slate-300'}`}>
                {c.format ? c.format(r[c.key], r) : r[c.key]}
              </td>
            ))}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Shell({ icon, title, sub, block, blockName, render }) {
  const [months, setMonths] = useState(12);
  const { data, error, loading, reload } = useOverview(months);
  const b = data?.[block];
  return (
    <div className="space-y-6">
      <Header icon={icon} title={title} sub={sub} months={months} setMonths={setMonths} onReload={reload} loading={loading} />
      {error && <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2"><AlertCircle className="w-4 h-4" /> {error}</div>}
      {!data && !error && <div className="p-10 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 text-center text-xs font-bold text-slate-400">Loading…</div>}
      {data && !b && <div className="p-10 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 text-center text-xs font-bold text-slate-500">Your role cannot see {blockName}.</div>}
      {data && b && render(b, data)}
    </div>
  );
}

const MODE_LABEL = { cash: 'Cash', upi: 'UPI', bank: 'Bank transfer', card: 'Card', cheque: 'Cheque' };

// ==========================================
// REVENUE
// ==========================================
export function RevenueAnalyticsView() {
  return (
    <Shell icon={IndianRupee} title="Revenue & collection" sub="Fee receipts, expenses and dues of your branch, from the finance records." block="revenue" blockName="finance numbers"
      render={(r) => (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Stat label="Collected" value={inr(r.collected)} sub={`${num(r.receipts)} receipts`} />
            <Stat label="Expenses" value={inr(r.expenses)} sub="incl. salary paid" />
            <Stat label="Net" value={inr(r.net)} tone={r.net < 0 ? 'text-rose-600' : 'text-emerald-600'} sub="collected − expenses" />
            <Stat label="Pending fees" value={inr(r.outstanding)} sub={`${num(r.outstandingCount)} students · ${inr(r.overdue)} overdue`} tone={r.overdue ? 'text-rose-600' : undefined} />
          </div>
          <Panel title="Collected and spent, month by month" sub="Hover a month for exact amounts">
            <ColumnChart rows={r.monthly} series={[{ key: 'collected', name: 'Collected' }, { key: 'expenses', name: 'Expenses' }]} format={inr} />
          </Panel>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <Panel title="By payment mode">
              <HBars rows={r.byMode.map((m) => ({ label: MODE_LABEL[m.mode] || m.mode, value: m.amount, sub: `${m.count}` }))} format={inr} />
            </Panel>
            <Panel title="By course (top 10)">
              <HBars rows={r.byCourse.map((c) => ({ label: c.course, value: c.amount }))} format={inr} />
            </Panel>
            <Panel title="Expenses by category">
              <HBars rows={r.expenseByCategory.map((c) => ({ label: c.category, value: c.amount }))} format={inr} empty="No expenses in this period" />
            </Panel>
          </div>
        </>
      )} />
  );
}

// ==========================================
// ADMISSIONS & LEADS
// ==========================================
export function AdmissionAnalyticsView() {
  return (
    <Shell icon={TrendingUp} title="Admissions & lead conversion" sub="Admission forms and inquiries of your branch, month by month." block="admissions" blockName="admissions"
      render={(a, all) => {
        const l = all.leads;
        return (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Stat label="Admission forms" value={num(a.total)} sub={`${num(a.status.approved + a.status.completed)} approved`} />
              <Stat label="Waiting approval" value={num(a.status.pending)} tone={a.status.pending ? 'text-amber-600' : undefined} />
              {l ? <Stat label="Leads" value={num(l.total)} sub={`${num(l.status.Enrolled)} enrolled`} /> : <Stat label="Rejected / cancelled" value={num(a.status.rejected + a.status.cancelled)} />}
              {l ? <Stat label="Lead conversion" value={`${l.conversion}%`} sub="enrolled ÷ leads" tone="text-blue-600" /> : <Stat label="Completed" value={num(a.status.completed)} />}
            </div>
            <Panel title="Admission forms per month" sub="All forms vs approved">
              <ColumnChart rows={a.monthly} series={[{ key: 'total', name: 'Forms' }, { key: 'approved', name: 'Approved' }]} />
            </Panel>
            {l && (
              <Panel title="New leads per month">
                <ColumnChart rows={l.monthly} series={[{ key: 'leads', name: 'Leads' }]} />
              </Panel>
            )}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Panel title="Approved admissions by course">
                <SimpleTable rows={a.byCourse} columns={[
                  { key: 'course', label: 'Course' },
                  { key: 'count', label: 'Admissions', right: true, format: num },
                  { key: 'fee', label: 'Fee booked', right: true, format: inr },
                  { key: 'discount', label: 'Discount', right: true, format: inr }
                ]} />
              </Panel>
              <Panel title="By counsellor" sub="Forms filled and approved">
                <SimpleTable rows={a.byCounsellor} columns={[
                  { key: 'name', label: 'Counsellor' },
                  { key: 'total', label: 'Forms', right: true, format: num },
                  { key: 'approved', label: 'Approved', right: true, format: num },
                  { key: 'fee', label: 'Fee booked', right: true, format: inr }
                ]} />
              </Panel>
            </div>
            {l && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <Panel title="Lead status">
                  <HBars rows={Object.entries(l.status).map(([k, v]) => ({ label: k, value: v }))} />
                </Panel>
                <Panel title="Top cities">
                  <HBars rows={l.byCity.map((c) => ({ label: c.city, value: c.count }))} />
                </Panel>
                <Panel title="Lead owners" sub="Leads · enrolled · calls">
                  <SimpleTable rows={l.byOwner} columns={[
                    { key: 'name', label: 'Counsellor' },
                    { key: 'leads', label: 'Leads', right: true, format: num },
                    { key: 'enrolled', label: 'Enrolled', right: true, format: num },
                    { key: 'calls', label: 'Calls', right: true, format: num }
                  ]} />
                </Panel>
              </div>
            )}
          </>
        );
      }} />
  );
}

// ==========================================
// COUNSELOR PERFORMANCE
// ==========================================
/** Leaderboard merging the leads block's byOwner (leads/calls/enrolled) with the
 * admissions block's byCounsellor (forms/approved/fee) on counsellor name — both
 * blocks already come from the same /admin/analytics/overview response. */
export function CounselorPerformanceView() {
  return (
    <Shell icon={UserCheck2} title="Counselor performance" sub="Leads worked, calls made and admissions closed, per counsellor." block="leads" blockName="leads"
      render={(l, all) => {
        const a = all.admissions;
        const merged = new Map();
        (l.byOwner || []).forEach((o) => merged.set(o.name, { name: o.name, leads: o.leads, enrolled: o.enrolled, calls: o.calls, forms: 0, approved: 0, fee: 0 }));
        (a?.byCounsellor || []).forEach((c) => {
          const row = merged.get(c.name) || { name: c.name, leads: 0, enrolled: 0, calls: 0 };
          row.forms = c.total;
          row.approved = c.approved;
          row.fee = c.fee;
          merged.set(c.name, row);
        });
        const rows = [...merged.values()]
          .map((r) => ({ ...r, conversion: r.leads ? Math.round((r.enrolled / r.leads) * 1000) / 10 : 0 }))
          .sort((x, y) => (y.enrolled - x.enrolled) || (y.leads - x.leads));
        const totalCalls = rows.reduce((s, r) => s + (r.calls || 0), 0);
        const totalEnrolled = rows.reduce((s, r) => s + (r.enrolled || 0), 0);

        return (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Stat label="Counsellors" value={num(rows.length)} />
              <Stat label="Leads worked" value={num(l.total)} />
              <Stat label="Calls logged" value={num(totalCalls)} />
              <Stat label="Enrolled" value={num(totalEnrolled)} sub={`${l.conversion}% conversion`} tone="text-emerald-600" />
            </div>
            <Panel title="By counsellor" sub="Sorted by students enrolled">
              <SimpleTable rows={rows} columns={[
                { key: 'name', label: 'Counsellor' },
                { key: 'leads', label: 'Leads', right: true, format: num },
                { key: 'calls', label: 'Calls', right: true, format: num },
                { key: 'enrolled', label: 'Enrolled', right: true, format: num },
                { key: 'conversion', label: 'Conversion', right: true, format: (v) => `${v}%` },
                { key: 'forms', label: 'Admission forms', right: true, format: num },
                { key: 'approved', label: 'Approved', right: true, format: num },
                { key: 'fee', label: 'Fee booked', right: true, format: inr }
              ]} empty="No counsellor activity in this period" />
            </Panel>
            <Panel title="Top by enrollments">
              <HBars rows={rows.filter((r) => r.enrolled > 0).map((r) => ({ label: r.name, value: r.enrolled }))} />
            </Panel>
          </>
        );
      }} />
  );
}

// ==========================================
// STUDENTS
// ==========================================
const STATUS_NAME = { registered: 'Registered only', admitted: 'Admitted', active: 'Active', completed: 'Completed', dropped: 'Dropped' };

export function StudentAnalyticsView() {
  return (
    <Shell icon={GraduationCap} title="Students" sub="Student records, attendance, certificates and placements of your branch." block="students" blockName="student numbers"
      render={(s) => (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Stat label="Students" value={num(s.total)} sub={`${num(s.byStatus.active || 0)} active · ${num(s.byStatus.admitted || 0)} admitted`} />
            <Stat label="Attendance (30 days)" value={s.attendance?.rate30 != null ? `${s.attendance.rate30}%` : '—'}
              sub={s.attendance ? `${num(s.attendance.below75)} of ${num(s.attendance.students)} below 75%` : 'No attendance access'}
              tone={s.attendance?.below75 ? 'text-amber-600' : undefined} />
            <Stat label="Certificates issued" value={s.certificates == null ? '—' : num(s.certificates)} sub="in this period" />
            <Stat label="Jobs / internships" value={s.placements ? `${num(s.placements.jobsSelected)} / ${num(s.placements.internships)}` : '—'}
              sub={s.placements?.bestPackageLpa ? `best ${s.placements.bestPackageLpa} LPA` : 'selected or joined'} />
          </div>
          <Panel title="New students per month" sub="Registered on the portal">
            <ColumnChart rows={s.monthly} series={[{ key: 'joined', name: 'Students' }]} />
          </Panel>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Panel title="By status">
              <HBars rows={Object.entries(s.byStatus).map(([k, v]) => ({ label: STATUS_NAME[k] || k, value: v }))} empty="No students" />
            </Panel>
            <Panel title="By branch">
              <HBars rows={s.byBranch.map((b) => ({ label: b.branch, value: b.count }))} empty="No students" />
            </Panel>
          </div>
        </>
      )} />
  );
}

// ==========================================
// REPORTS CENTRE
// ==========================================
const today = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const yearAgo = () => { const d = new Date(Date.now() + 5.5 * 3600e3); d.setUTCMonth(d.getUTCMonth() - 11, 1); return d.toISOString().slice(0, 10); };

function ReportModal({ report, onClose }) {
  const [from, setFrom] = useState(yearAgo());
  const [to, setTo] = useState(today());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = report.noPeriod ? '' : `?from=${from}&to=${to}`;
      setData(await getJson(`/admin/reports/${report.key}${qs}`));
    } catch (e) { setError(e.message); setData(null); }
    setLoading(false);
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => {
    const all = data?.rows || [];
    const rx = q.trim().toLowerCase();
    return rx ? all.filter((r) => Object.values(r).some((v) => String(v).toLowerCase().includes(rx))) : all;
  }, [data, q]);
  const shown = rows.slice(0, 300);
  const file = `${report.key}${data?.from ? `_${data.from}_to_${data.to}` : `_${today()}`}.csv`;

  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/50 flex items-center justify-center p-3" onClick={onClose}>
      <div className="bg-white dark:bg-slate-900 rounded-3xl w-full max-w-6xl max-h-[92vh] flex flex-col shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-slate-900 dark:text-slate-100">{report.title}</h2>
              <p className="text-[11px] font-semibold text-slate-500">{report.desc}</p>
            </div>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close"><X className="w-4 h-4" /></button>
          </div>
          <div className="flex flex-wrap items-end gap-2 text-xs">
            {!report.noPeriod && (
              <>
                <label className="font-bold text-slate-600">From<input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="block mt-0.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800" /></label>
                <label className="font-bold text-slate-600">To<input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="block mt-0.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800" /></label>
                <button onClick={load} className="px-3 py-2 rounded-xl bg-slate-900 text-white font-bold cursor-pointer">Apply</button>
              </>
            )}
            <div className="relative ml-auto">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search in report…" className="pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 dark:bg-slate-800 w-56" />
            </div>
            <button onClick={() => exportToCsv(file, data.columns, rows)} disabled={!rows.length}
              className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-bold flex items-center gap-1.5 cursor-pointer">
              <Download className="w-4 h-4" /> CSV ({num(rows.length)})
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-auto">
          {loading && <div className="p-10 text-center text-xs font-bold text-slate-400 flex items-center justify-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Building report…</div>}
          {error && <div className="m-5 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">{error}</div>}
          {!loading && data && rows.length === 0 && <div className="p-10 text-center text-xs font-bold text-slate-400">No records{report.noPeriod ? '' : ' in this period'}.</div>}
          {!loading && data && rows.length > 0 && (
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800">
                <tr>{data.columns.map((c) => <th key={c} className="text-left px-3 py-2 text-[11px] font-extrabold text-slate-600 dark:text-slate-300 whitespace-nowrap">{c}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {shown.map((r, i) => (
                  <tr key={i} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    {data.columns.map((c) => <td key={c} className="px-3 py-2 whitespace-nowrap text-slate-700 dark:text-slate-300">{String(r[c] ?? '')}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {data && rows.length > shown.length && (
          <div className="px-5 py-2.5 border-t border-slate-100 dark:border-slate-800 text-[11px] font-semibold text-slate-500">
            Showing first {shown.length} of {num(rows.length)} rows. The CSV has all of them.{data.truncated ? ' The report stops at 5,000 rows; pick a shorter period for more.' : ''}
          </div>
        )}
      </div>
    </div>
  );
}

export function ReportsView() {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);

  useEffect(() => {
    getJson('/admin/reports').then(setList).catch((e) => setError(e.message));
  }, []);

  const groups = useMemo(() => {
    const m = new Map();
    for (const r of list || []) { if (!m.has(r.group)) m.set(r.group, []); m.get(r.group).push(r); }
    return [...m.entries()];
  }, [list]);

  return (
    <div className="space-y-6">
      <Header icon={FileSpreadsheet} title="Reports" sub="Open a report to preview it, pick dates, search, and download it as CSV (opens in Excel)." />
      {error && <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2"><AlertCircle className="w-4 h-4" /> {error}</div>}
      {!list && !error && <div className="p-10 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 text-center text-xs font-bold text-slate-400">Loading…</div>}
      {list && list.length === 0 && <div className="p-10 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 text-center text-xs font-bold text-slate-500">Your role has no reports.</div>}
      {groups.map(([group, items]) => (
        <div key={group} className="space-y-3">
          <div className="text-[11px] font-black uppercase tracking-wider text-slate-400 px-1">{group}</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((r) => (
              <button key={r.key} onClick={() => setOpen(r)}
                className="text-left bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-2xs hover:border-blue-300 hover:shadow-md transition-all cursor-pointer flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 flex items-center justify-center"><FileSpreadsheet className="w-4 h-4" /></div>
                  <div className="text-sm font-black text-slate-900 dark:text-slate-100">{r.title}</div>
                </div>
                <div className="text-[11px] font-semibold text-slate-500 flex-1">{r.desc}</div>
                <div className="text-[11px] font-black text-blue-600 flex items-center gap-1">Preview & download <Download className="w-3.5 h-3.5" /></div>
              </button>
            ))}
          </div>
        </div>
      ))}
      {open && <ReportModal report={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
