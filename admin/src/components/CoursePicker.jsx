/**
 * Course dropdown for batch / admission forms.
 * Step 1: pick a category (same tiles as the website). Step 2: pick a course of
 * that category; each course shows its course code. Search looks in all categories.
 * Typing a custom course name is still allowed.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, Layers } from 'lucide-react';
import { loadCourseCatalog, findCourse } from '../utils/courseCatalog';

export default function CoursePicker({ value, onChange, inputCls = '', placeholder = 'Select a course', required = false }) {
  const [catalog, setCatalog] = useState(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [catId, setCatId] = useState('');
  const [subId, setSubId] = useState('');
  const boxRef = useRef(null);

  useEffect(() => {
    loadCourseCatalog().then(setCatalog).catch(() => setCatalog({ groups: [], byTitle: new Map() }));
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const selected = findCourse(catalog, value);
  const groups = catalog?.groups || [];

  // When opening, start on the selected course's category (or the first one)
  useEffect(() => {
    if (!open || !groups.length) return;
    const own = selected && groups.find((g) => g.label === selected.group);
    setCatId((cur) => (own ? own.id : cur && groups.some((g) => g.id === cur) ? cur : groups[0].id));
    if (own) setSubId(selected.sub || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, catalog]);

  const needle = q.toLowerCase().trim();
  const activeGroup = groups.find((g) => g.id === catId) || groups[0];
  const subs = activeGroup?.subs || [];
  const activeSub = subs.find((x) => x.id === subId) || subs[0] || null;
  const shownCourses = activeGroup ? (activeSub ? activeGroup.courses.filter((c) => c.sub === activeSub.id) : activeGroup.courses) : [];

  const results = useMemo(() => {
    if (!needle) return null;
    return groups
      .map((g) => ({
        ...g,
        courses: g.courses.filter((c) => c.title.toLowerCase().includes(needle) || c.code.toLowerCase().includes(needle))
      }))
      .filter((g) => g.courses.length);
  }, [groups, needle]);

  const pick = (course) => {
    onChange(course.title, course);
    setOpen(false);
    setQ('');
  };
  const useTyped = () => {
    onChange(q.trim(), null);
    setOpen(false);
    setQ('');
  };

  const CourseRow = ({ c }) => {
    const active = selected?.title === c.title;
    return (
      <button
        type="button"
        onClick={() => pick(c)}
        className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-left text-xs font-semibold border-l-2 ${
          active ? 'bg-orange-50 border-orange-500 text-orange-700' : 'border-transparent text-slate-800 hover:bg-slate-50'
        }`}
      >
        <span className="truncate">{c.title}</span>
        <span className="shrink-0 min-w-[52px] text-center px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-[10.5px] font-black tracking-wide">{c.code}</span>
      </button>
    );
  };

  return (
    <div className="relative" ref={boxRef}>
      <button type="button" onClick={() => setOpen((o) => !o)} className={`${inputCls} flex items-center gap-2 text-left`}>
        {selected && (
          <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-orange-100 text-orange-700 font-mono text-[11px] font-black tracking-wide">{selected.code}</span>
        )}
        <span className={`flex-1 truncate ${value ? 'text-slate-900' : 'text-slate-400'}`}>{value || placeholder}</span>
        {selected && <span className="hidden sm:inline shrink-0 text-[10px] font-bold text-slate-400">{selected.group}</span>}
        <ChevronDown className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {/* keeps the native "required" check working */}
      {required && <input tabIndex={-1} aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0 opacity-0 pointer-events-none" value={value || ''} onChange={() => {}} required />}

      {open && (
        <div className="relative z-20 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden">
          <div className="p-2 border-b border-slate-100">
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200">
              <Search className="w-3.5 h-3.5 text-slate-400" />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setOpen(false);
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const first = results?.[0]?.courses[0];
                    if (first) pick(first);
                    else if (q.trim()) useTyped();
                  }
                }}
                placeholder="Search course or code…"
                className="flex-1 bg-transparent text-xs font-semibold outline-none"
              />
            </div>
          </div>

          {!catalog && <div className="px-3 py-4 text-xs text-slate-500">Loading courses…</div>}

          {/* STEP 1: category tiles */}
          {catalog && !needle && groups.length > 0 && (
            <div className="p-2 grid grid-cols-3 gap-1.5 border-b border-slate-100 bg-slate-50/60">
              {groups.map((g) => {
                const active = g.id === activeGroup?.id;
                return (
                  <button
                    type="button"
                    key={g.id}
                    onClick={() => { setCatId(g.id); setSubId(''); }}
                    className={`flex flex-col items-center gap-1 p-1.5 rounded-lg border text-center transition-colors ${
                      active ? 'bg-white border-orange-400 ring-2 ring-orange-100' : 'bg-white border-slate-200 hover:border-orange-200'
                    }`}
                  >
                    {g.icon ? (
                      <img src={g.icon} alt="" loading="lazy" className="w-9 h-9 object-contain" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                    ) : (
                      <Layers className="w-6 h-6 text-slate-400" />
                    )}
                    <span className={`text-[10px] leading-tight font-bold ${active ? 'text-orange-700' : 'text-slate-700'}`}>{g.label}</span>
                    <span className="text-[9.5px] font-semibold text-slate-400">{g.courses.length} courses</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* STEP 2: courses of the chosen category (or search results) */}
          <div className="max-h-64 overflow-y-auto">
            {catalog && !needle && activeGroup && (
              <>
                {subs.length > 0 ? (
                  <div className="sticky top-0 z-10 p-1.5 bg-white border-b border-slate-100">
                    <div className="flex gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200">
                      {subs.map((sub) => {
                        const on = sub.id === activeSub?.id;
                        const n = activeGroup.courses.filter((c) => c.sub === sub.id).length;
                        return (
                          <button
                            type="button"
                            key={sub.id}
                            onClick={() => setSubId(sub.id)}
                            className={`flex-1 px-2 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${on ? 'bg-white text-orange-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
                          >
                            {sub.label} <span className={on ? 'text-orange-400' : 'text-slate-400'}>{n}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="sticky top-0 z-10 px-3 py-1.5 bg-slate-100 text-[10.5px] font-black uppercase tracking-wider text-slate-600 flex items-center justify-between">
                    <span>{activeGroup.label}</span>
                    <span className="text-slate-400">{activeGroup.courses.length}</span>
                  </div>
                )}
                {shownCourses.map((c) => <CourseRow key={c.title} c={c} />)}
              </>
            )}

            {needle && results?.map((g) => (
              <div key={g.id}>
                <div className="sticky top-0 z-10 px-3 py-1.5 bg-slate-100 text-[10.5px] font-black uppercase tracking-wider text-slate-600 flex items-center justify-between">
                  <span>{g.label}</span>
                  <span className="text-slate-400">{g.courses.length}</span>
                </div>
                {g.courses.map((c) => <CourseRow key={c.title} c={c} />)}
              </div>
            ))}

            {needle && results && !results.length && (
              <div className="px-3 py-3 text-xs text-slate-500">
                No course found.
                <button type="button" onClick={useTyped} className="ml-1 font-bold text-orange-600 hover:underline">Use “{q.trim()}”</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
