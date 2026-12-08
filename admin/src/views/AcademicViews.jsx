/**
 * Academic screens:
 *  - ModulesLessonsView: read-only syllabus of each catalogue course plus the topics
 *    each batch has covered (courses are edited in the website course manager).
 *  - AcademicMyBatchView: show/hide "My Batch" on the website + running batch roster.
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen, Check, EyeOff, RefreshCw, School, Layers, Users, CalendarDays,
  AlertCircle, ChevronDown, ChevronRight, Search
} from 'lucide-react';
import { apiFetch } from '../models/apiClient';
import { systemModel } from '../models/systemModel';
import { batchModel } from '../models/batchModel';

const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const STATUS_TONE = {
  running: 'bg-emerald-100 text-emerald-700',
  upcoming: 'bg-blue-100 text-blue-700',
  completed: 'bg-slate-100 text-slate-600'
};

// ==========================================
// SYLLABUS MODULES & TOPIC COVERAGE (read-only)
// ==========================================
function BatchCoverage({ b, moduleCount }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/60">
      <button onClick={() => setOpen((v) => !v)} className="w-full p-3 flex items-center justify-between gap-3 text-left cursor-pointer">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-[10px] font-black px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">{b.code}</span>
            <span className="text-xs font-extrabold text-slate-900 truncate">{b.name}</span>
            <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${STATUS_TONE[b.status] || STATUS_TONE.completed}`}>{b.status}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {b.teacherName || 'No teacher'} · {b.students} student{b.students === 1 ? '' : 's'} · {b.timing}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="text-right">
            <div className="text-xs font-black text-slate-900">{b.topicsCount} topic{b.topicsCount === 1 ? '' : 's'}</div>
            <div className="text-[10px] text-slate-400">{b.lastTopicDate ? `last ${fmt(b.lastTopicDate)}` : 'none logged yet'}</div>
          </div>
          {open ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
        </div>
      </button>
      {open && (
        <div className="px-3 pb-3 space-y-1.5">
          {b.recentTopics.length === 0 && <div className="text-[11px] text-slate-400 font-semibold">The teacher has not logged any topic for this batch.</div>}
          {b.recentTopics.map((t, i) => (
            <div key={i} className="flex items-start justify-between gap-3 p-2 rounded-xl bg-white border border-slate-100 text-[11px]">
              <span className="font-bold text-slate-800">{t.title}</span>
              <span className="text-slate-400 shrink-0">{fmt(t.date)}{t.by ? ` · ${t.by}` : ''}</span>
            </div>
          ))}
          {b.topicsCount > b.recentTopics.length && <div className="text-[10px] text-slate-400 font-semibold">Showing the latest {b.recentTopics.length}. All topics are in Batches.</div>}
          {moduleCount > 0 && <div className="text-[10px] text-slate-400">Syllabus has {moduleCount} module{moduleCount === 1 ? '' : 's'}; topics are logged per class, so they are not matched one-to-one.</div>}
        </div>
      )}
    </div>
  );
}

export function ModulesLessonsView() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const [q, setQ] = useState('');

  const load = async () => {
    setError('');
    try {
      const res = await apiFetch('/admin/syllabus');
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) throw new Error(json.message || `Request failed (${res.status})`);
      setData(json.data);
    } catch (e) {
      setError(e.message || 'Could not load');
    }
  };
  useEffect(() => { load(); }, []);

  const courses = useMemo(() => {
    const list = data?.courses || [];
    const rx = q.trim().toLowerCase();
    // courses with batches first, then active ones
    return list
      .filter((c) => !rx || c.title.toLowerCase().includes(rx))
      .sort((a, b) => (b.batches.length - a.batches.length) || (Number(b.isActive) - Number(a.isActive)) || a.title.localeCompare(b.title));
  }, [data, q]);

  useEffect(() => {
    if (!courses.length) return;
    if (!courses.some((c) => String(c.id) === selected)) setSelected(String(courses[0].id));
  }, [courses, selected]);

  const course = courses.find((c) => String(c.id) === selected);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs">
        <div>
          <h1 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2"><Layers className="w-5 h-5 text-blue-600" /> Syllabus & Topics Covered</h1>
          <p className="text-xs font-semibold text-slate-500">Each course's modules and what every batch has studied so far. Edit modules in Courses (website).</p>
        </div>
        <button onClick={load} className="self-start sm:self-auto p-2 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer" title="Refresh">
          <RefreshCw className="w-4 h-4 text-slate-600" />
        </button>
      </div>

      {error && <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2"><AlertCircle className="w-4 h-4" /> {error}</div>}
      {!data && !error && <div className="p-10 bg-white rounded-3xl border border-slate-200 text-center text-xs font-bold text-slate-400">Loading…</div>}

      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-5">
          {/* course list */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-2xs p-3 space-y-2 max-h-72 lg:max-h-[70vh] overflow-y-auto">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search course…" className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium outline-none focus:border-blue-500" />
            </div>
            {courses.length === 0 && <div className="p-4 text-center text-[11px] text-slate-400 font-semibold">No course found</div>}
            {courses.map((c) => (
              <button key={c.id} onClick={() => setSelected(String(c.id))}
                className={`w-full text-left p-3 rounded-2xl border text-xs transition-all cursor-pointer ${String(c.id) === selected ? 'bg-blue-50 border-blue-200' : 'bg-white border-transparent hover:bg-slate-50'}`}>
                <div className="font-extrabold text-slate-900 leading-snug">{c.title}</div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {c.modules.length} module{c.modules.length === 1 ? '' : 's'} · {c.batches.length} batch{c.batches.length === 1 ? '' : 'es'}{!c.isActive ? ' · hidden on site' : ''}
                </div>
              </button>
            ))}
          </div>

          {/* selected course */}
          <div className="space-y-5">
            {course && (
              <>
                <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-4">
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <h2 className="text-base font-black text-slate-900">{course.title}</h2>
                      <p className="text-[11px] text-slate-500 font-semibold">{[course.duration, course.level].filter(Boolean).join(' · ')}</p>
                    </div>
                    <BookOpen className="w-5 h-5 text-blue-600 shrink-0" />
                  </div>
                  {course.modules.length === 0 ? (
                    <div className="text-xs text-slate-400 font-semibold">No syllabus modules added for this course yet. Add them in Courses (website).</div>
                  ) : (
                    <ol className="space-y-2">
                      {course.modules.map((m, i) => (
                        <li key={i} className="flex items-start gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-100">
                          <span className="w-6 h-6 rounded-lg bg-blue-600 text-white text-[11px] font-black flex items-center justify-center shrink-0">{i + 1}</span>
                          <div>
                            <div className="text-xs font-extrabold text-slate-900">{m.title}</div>
                            {m.desc && <div className="text-[11px] text-slate-500 mt-0.5">{m.desc}</div>}
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                  {course.projects.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {course.projects.map((p, i) => (
                        <span key={i} className="px-2 py-1 rounded-lg bg-violet-50 border border-violet-100 text-violet-700 text-[10px] font-bold">{p.name}{p.tech ? ` · ${p.tech}` : ''}</span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-3">
                  <h3 className="text-sm font-black text-slate-900 flex items-center gap-2"><Users className="w-4 h-4 text-emerald-600" /> Batches of this course</h3>
                  {course.batches.length === 0
                    ? <div className="text-xs text-slate-400 font-semibold">No batch of this course in your branch.</div>
                    : course.batches.map((b) => <BatchCoverage key={b.id} b={b} moduleCount={course.modules.length} />)}
                </div>
              </>
            )}

            {data.otherBatches.length > 0 && (
              <div className="bg-white p-6 rounded-3xl border border-amber-200 shadow-2xs space-y-3">
                <h3 className="text-sm font-black text-slate-900">Batches with a course name not in the catalogue</h3>
                <p className="text-[11px] text-slate-500">Their course name does not match any course title exactly, so no syllabus is shown for them.</p>
                {data.otherBatches.map((b) => <BatchCoverage key={b.id} b={b} moduleCount={0} />)}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ==========================================
// MY BATCH (STUDENT PORTAL) MANAGEMENT
// ==========================================
export function AcademicMyBatchView() {
  const [showMyBatch, setShowMyBatch] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const [batches, setBatches] = useState([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      const [settingsRes, batchRes] = await Promise.allSettled([
        systemModel.getSettings(),
        batchModel.list({ status: 'running', limit: 200 })
      ]);
      if (!alive) return;
      if (settingsRes.status === 'fulfilled' && settingsRes.value?.data?.showMyBatchNav !== undefined) {
        setShowMyBatch(settingsRes.value.data.showMyBatchNav !== false);
      }
      if (batchRes.status === 'fulfilled') setBatches(batchRes.value?.data || []);
      setLoading(false);
    })();
    return () => { alive = false; };
  }, []);

  const handleToggle = async (newVal) => {
    setShowMyBatch(newVal);
    setSaving(true);
    setMsg(null);
    const res = await systemModel.updateSettings({ showMyBatchNav: newVal });
    setSaving(false);
    if (res?.success) setMsg({ ok: true, text: 'Saved' });
    else {
      setShowMyBatch(!newVal);
      setMsg({ ok: false, text: res?.message || 'Could not save' });
    }
  };

  const rx = search.trim().toLowerCase();
  const rows = batches.filter((b) => !rx || [b.name, b.code, b.courseName, b.teacherName].some((v) => String(v || '').toLowerCase().includes(rx)));
  const totalStudents = batches.reduce((s, b) => s + (b.studentCount || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs">
        <div>
          <h1 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <School className="w-6 h-6 text-orange-500" /> My Batch (student portal)
          </h1>
          <p className="text-xs font-semibold text-slate-500 mt-0.5">
            Students see attendance, fees, syllabus, ID card and certificate under “My Batch” on the website.
          </p>
        </div>
        {msg && (
          <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold ${msg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-rose-50 border-rose-200 text-rose-700'}`}>
            {msg.ok ? <Check className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />} {msg.text}
          </div>
        )}
      </div>

      <div className="bg-white p-6 rounded-3xl border-2 border-orange-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-extrabold text-slate-900">Show “My Batch” in the website menu</h2>
            {showMyBatch ? (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-700 border border-emerald-200">Visible</span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 border border-rose-200 flex items-center gap-1"><EyeOff className="w-3 h-3" /> Hidden</span>
            )}
          </div>
          <p className="text-xs text-slate-600 font-medium max-w-2xl">
            Off karne par website ke menu se “My Batch” hat jayega. Students ka data safe rehta hai; on karte hi wapas dikhega.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={() => handleToggle(!showMyBatch)}
            disabled={loading || saving}
            className={`w-16 h-9 flex items-center rounded-full p-1 cursor-pointer transition-colors duration-300 ${showMyBatch ? 'bg-orange-500' : 'bg-slate-300'} disabled:opacity-50 shadow-inner`}
            title={showMyBatch ? 'Hide My Batch' : 'Show My Batch'}
          >
            <div className={`bg-white w-7 h-7 rounded-full shadow-md transform transition-transform duration-300 flex items-center justify-center ${showMyBatch ? 'translate-x-7' : 'translate-x-0'}`}>
              {saving ? <RefreshCw className="w-3.5 h-3.5 text-slate-400 animate-spin" /> : showMyBatch ? <Check className="w-4 h-4 text-orange-600" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
            </div>
          </button>
        </div>
      </div>

      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">Running batches ({rows.length})</h3>
            <p className="text-xs text-slate-500 font-medium">{totalStudents} student{totalStudents === 1 ? '' : 's'} in running batches of your branch</p>
          </div>
          <input
            type="text" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Search batch, course, teacher…"
            className="w-full sm:w-64 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium outline-none focus:border-orange-500"
          />
        </div>

        {loading ? (
          <div className="py-10 text-center text-slate-400 font-semibold text-xs">Loading…</div>
        ) : rows.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-[11px] font-extrabold text-slate-600 uppercase border-b border-slate-200">
                  <th className="py-2.5 px-3">Batch</th>
                  <th className="py-2.5 px-3">Course</th>
                  <th className="py-2.5 px-3">Timing</th>
                  <th className="py-2.5 px-3">Teacher</th>
                  <th className="py-2.5 px-3">Students</th>
                  <th className="py-2.5 px-3">Dates</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-medium">
                {rows.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3">
                      <div className="font-bold text-slate-900">{b.name}</div>
                      <div className="font-mono text-[10px] text-blue-700">{b.code} · {b.branchCode}</div>
                    </td>
                    <td className="py-3 px-3 font-semibold text-slate-800">{b.courseName}</td>
                    <td className="py-3 px-3 text-slate-600 text-[11px]">{(b.days || []).join(', ')}<br />{b.startTime}–{b.endTime}</td>
                    <td className="py-3 px-3 font-bold text-slate-700">{b.teacherName || <span className="text-slate-400 font-semibold">Not set</span>}</td>
                    <td className="py-3 px-3"><span className="font-black text-slate-900">{b.studentCount}</span><span className="text-slate-400"> / {b.capacity}</span></td>
                    <td className="py-3 px-3 text-[11px] text-slate-500 flex items-center gap-1"><CalendarDays className="w-3.5 h-3.5" /> {fmt(b.startDate) || '—'} → {fmt(b.endDate) || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-12 text-center text-slate-400 font-semibold text-xs">No running batch. Create one in Batches.</div>
        )}
      </div>
    </div>
  );
}
