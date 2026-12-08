/**
 * Counsellor Reports: every talk a counsellor saved on a lead (what the student
 * said, call result, status change). Master Admin / branch managers see every
 * counsellor; a counsellor sees only the reports they sent.
 */
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { FileText, RefreshCw, Search, Users, ArrowRight, Calendar, Phone, Award, MessageSquare } from 'lucide-react';
import { callingModel } from '../models/callingModel';
import { CALL_RESULTS, talkTime } from '../components/LeadTalkHistory';
import { useAuth } from '../context/AuthContext';

const RESULT = Object.fromEntries(CALL_RESULTS.map((r) => [r.key, r]));
const istKey = (d) => new Date(d.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const daysAgo = (n) => istKey(new Date(Date.now() - n * 24 * 3600 * 1000));

const RANGES = [
  { key: 'today', label: 'Today', from: () => daysAgo(0), to: () => daysAgo(0) },
  { key: 'yesterday', label: 'Yesterday', from: () => daysAgo(1), to: () => daysAgo(1) },
  { key: '7d', label: '7 days', from: () => daysAgo(6), to: () => daysAgo(0) },
  { key: '30d', label: '30 days', from: () => daysAgo(29), to: () => daysAgo(0) }
];

export function CounsellorReportsView() {
  const { user } = useAuth();
  const [range, setRange] = useState('today');
  const [from, setFrom] = useState(daysAgo(0));
  const [to, setTo] = useState(daysAgo(0));
  const [by, setBy] = useState('');
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const pickRange = (key) => {
    const r = RANGES.find((x) => x.key === key);
    setRange(key);
    if (r) { setFrom(r.from()); setTo(r.to()); }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await callingModel.talkReport({ from, to, by, q }));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [from, to, by, q]);

  useEffect(() => {
    const t = setTimeout(load, q ? 350 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  const seesAll = Boolean(data?.seesAll);
  useEffect(() => {
    if (seesAll) callingModel.callers().then(setStaff).catch(() => setStaff([]));
  }, [seesAll]);

  // Counsellor filter: staff list + anyone who appears in the reports
  const people = useMemo(() => {
    const m = new Map(staff.map((s) => [String(s.id), { id: String(s.id), name: s.name, role: s.roleName }]));
    (data?.summary || []).forEach((p) => { if (p.id && !m.has(String(p.id))) m.set(String(p.id), { id: String(p.id), name: p.name, role: '' }); });
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [staff, data]);

  const rows = data?.data || [];
  const totals = data?.totals || { reports: 0, students: 0, enrolled: 0, byResult: {} };

  return (
    <div className="space-y-5">
      {/* HEADER */}
      <div className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
              <FileText className="w-5 h-5 text-blue-600" />
              {seesAll || !data ? 'Counsellor Reports' : 'My Reports'}
            </h1>
            <p className="text-xs font-semibold text-slate-500">
              {seesAll
                ? 'What each counsellor talked about with students, and who sent each report'
                : `Reports you sent${user?.name ? ` (${user.name})` : ''}. Master Admin can see them.`}
            </p>
          </div>
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 self-start px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold border border-slate-200 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-2xl border border-slate-200/80">
            {RANGES.map((r) => (
              <button
                key={r.key}
                onClick={() => pickRange(r.key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${range === r.key ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
              >
                {r.label}
              </button>
            ))}
          </div>
          <input type="date" value={from} max={to} onChange={(e) => { setRange('custom'); setFrom(e.target.value); }}
            className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white" />
          <span className="text-xs font-bold text-slate-400">to</span>
          <input type="date" value={to} min={from} onChange={(e) => { setRange('custom'); setTo(e.target.value); }}
            className="px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white" />

          {seesAll && (
            <select value={by} onChange={(e) => setBy(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-white cursor-pointer">
              <option value="">All counsellors</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.role ? ` (${p.role})` : ''}</option>)}
            </select>
          )}

          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Student name, phone or words in the report"
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white outline-none focus:border-blue-400" />
          </div>
        </div>
      </div>

      {error && <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold rounded-2xl p-3">{error}</div>}

      {/* TOTALS */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Reports', value: totals.reports, icon: MessageSquare, cls: 'text-blue-600 bg-blue-50' },
          { label: 'Students talked to', value: totals.students, icon: Phone, cls: 'text-indigo-600 bg-indigo-50' },
          { label: 'Interested / Ready', value: (totals.byResult?.interested || 0) + (totals.byResult?.counselling_ready || 0), icon: Users, cls: 'text-emerald-600 bg-emerald-50' },
          { label: 'Enrolled', value: totals.enrolled, icon: Award, cls: 'text-amber-600 bg-amber-50' }
        ].map((t) => (
          <div key={t.label} className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center gap-3">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${t.cls}`}><t.icon className="w-4 h-4" /></div>
            <div>
              <p className="text-lg font-black text-slate-900 leading-none">{t.value}</p>
              <p className="text-[11px] font-bold text-slate-500 mt-1">{t.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* PER COUNSELLOR (master admin) */}
      {seesAll && (data?.summary || []).length > 0 && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-2xs overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500 border-b border-slate-100">
                <th className="py-3 px-4 font-black">Counsellor</th>
                <th className="py-3 px-3 font-black">Reports</th>
                <th className="py-3 px-3 font-black">Students</th>
                {CALL_RESULTS.map((r) => <th key={r.key} className="py-3 px-3 font-black whitespace-nowrap">{r.label}</th>)}
                <th className="py-3 px-3 font-black">Enrolled</th>
              </tr>
            </thead>
            <tbody>
              {data.summary.map((p) => (
                <tr key={String(p.id || p.name)}
                  onClick={() => p.id && setBy(by === String(p.id) ? '' : String(p.id))}
                  className={`border-b border-slate-50 last:border-0 cursor-pointer hover:bg-blue-50/40 ${by && by === String(p.id) ? 'bg-blue-50' : ''}`}>
                  <td className="py-3 px-4 font-extrabold text-slate-900 whitespace-nowrap">{p.name}</td>
                  <td className="py-3 px-3 font-black text-blue-700">{p.reports}</td>
                  <td className="py-3 px-3 font-bold text-slate-700">{p.students}</td>
                  {CALL_RESULTS.map((r) => <td key={r.key} className="py-3 px-3 font-bold text-slate-600">{p.byResult?.[r.key] || 0}</td>)}
                  <td className="py-3 px-3 font-black text-amber-700">{p.enrolled}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* REPORT FEED */}
      <div className="space-y-2.5">
        {!loading && rows.length === 0 && (
          <div className="bg-white p-10 rounded-3xl border border-slate-200/80 text-center">
            <MessageSquare className="w-6 h-6 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-black text-slate-800">No reports in this period</p>
            <p className="text-xs font-semibold text-slate-500 mt-1">Reports appear here when a counsellor saves a talk from Follow-ups → History.</p>
          </div>
        )}
        {rows.map((r, i) => (
          <div key={`${r.leadId}-${r.at}-${i}`} className="bg-white rounded-2xl border border-slate-200/80 p-4 text-xs space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 font-black border border-blue-100">
                <Users className="w-3 h-3" /> {r.byName || 'Staff'}
              </span>
              <span className="text-slate-400 font-semibold">{talkTime(r.at)}</span>
              {r.result && RESULT[r.result] && (
                <span className={`px-2 py-0.5 rounded-full font-bold border ${RESULT[r.result].cls}`}>{RESULT[r.result].label}</span>
              )}
              {r.leadStatus && (
                <span className="inline-flex items-center gap-1 font-bold text-slate-600">
                  {r.fromStatus || 'New'} <ArrowRight className="w-3 h-3" /> {r.leadStatus}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-500 font-semibold">
              <span className="font-extrabold text-sm text-slate-900">{r.name}</span>
              {r.phone && <a href={`tel:${r.phone}`} className="text-blue-600 font-mono font-bold hover:underline">+91 {r.phone}</a>}
              {r.course && <span>Course: <strong className="text-slate-700">{r.course}</strong></span>}
              {r.leadCode && <span className="font-mono text-[11px] text-slate-400">{r.leadCode}</span>}
            </div>
            {r.note && <p className="text-slate-700 font-medium bg-slate-50 border border-slate-100 rounded-xl p-2.5 whitespace-pre-wrap break-words">"{r.note}"</p>}
            {r.followUpAt && (
              <p className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
                <Calendar className="w-3 h-3" /> Next call: {talkTime(r.followUpAt)}
              </p>
            )}
          </div>
        ))}
        {data?.truncated && <p className="text-center text-[11px] font-bold text-slate-400">Showing the latest 500. Choose a shorter period to see older ones.</p>}
      </div>
    </div>
  );
}
