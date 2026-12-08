import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import {
  Home, Bell, Users, PhoneCall, UserCheck, GraduationCap,
  MessageCircle, BookOpen, Layers, CalendarDays, UserCheck2, CheckSquare,
  Award, FileText, IndianRupee, Receipt, Image, ImagePlus,
  Users2, Globe, Search, BarChart3, PieChart, Zap,
  Key, ShieldAlert, Database, Settings, LogOut, X, ChevronLeft, FileSpreadsheet,
  Megaphone, School, Building2, Briefcase, Wallet, ClipboardList, Clock, Contact2
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { TAB_MODULES } from '../config/tabAccess';
import { useWorkQueue } from '../controllers/useWorkQueue';
import CommandPalette from './glass/CommandPalette';
import { EASE } from './glass/GlassKit';

const W_OPEN = 260;
const W_RAIL = 84;

// lg breakpoint: the rail can only collapse on a wide screen
function useIsDesktop() {
  const q = '(min-width: 1024px)';
  const [ok, setOk] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setOk(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return ok;
}

// Label bubble shown beside an icon when the rail is collapsed
function RailTip({ tip }) {
  return createPortal(
    <AnimatePresence>
      {tip && (
        <motion.div
          key={tip.label}
          className="fixed z-[100000] pointer-events-none px-3 py-1.5 rounded-full text-[12px] font-semibold text-white bg-[#1d1714]/90 shadow-lg"
          style={{ top: tip.top, left: tip.left }}
          initial={{ opacity: 0, x: -6, scale: 0.95 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: -4, scale: 0.97 }}
          transition={{ duration: 0.16 }}
        >
          {tip.label}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

export default function Sidebar({ activeTab, setActiveTab, isOpen, setIsOpen, todayLeadsCount, collapsed = false, setCollapsed }) {
  const { user, logout, can } = useAuth();
  const pending = useWorkQueue().data?.total || 0;
  const isDesktop = useIsDesktop();
  const rail = isDesktop && collapsed;
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [tip, setTip] = useState(null);
  // Teacher role: only own batches; website setting and full student list are hidden
  const teacherOnly = Boolean(user?.access?.ownBatchesOnly && !user?.access?.isOwner);
  const TEACHER_HIDDEN = ['academic-my-batch', 'crm-students'];
  const manager = user?.access?.isOwner || can('staff', 'view');

  const navSections = [
    {
      title: 'MAIN',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: Home, keywords: 'home overview' },
        // Open to every staff role: send own daily report; Master Admin sees everyone's
        { id: 'daily-reports', label: manager ? 'Management Reports' : 'My Daily Report', icon: ClipboardList },
        // Open to every staff role: own check-in/out; Master Admin sees everyone
        { id: 'staff-attendance', label: manager ? 'Staff Attendance' : 'My Attendance', icon: Clock, keywords: 'check in punch' },
        // Open to every staff role: own salary; Master Admin / Staff Salary role manage everyone
        { id: 'salary', label: (user?.access?.isOwner || can('payroll', 'view')) ? 'Staff Salary' : 'My Salary', icon: Wallet, keywords: 'payroll' },
        { id: 'id-cards', label: user?.access?.isOwner ? 'ID Cards' : 'My ID Card', icon: Contact2, keywords: 'identity badge staff student' },
        { id: 'visitors', label: 'Visitors', icon: Zap, badge: 'Live', tone: 'live' }
      ]
    },
    {
      title: 'CRM',
      items: [
        { id: 'leads', label: 'Lead Inquiries', icon: Users, badge: todayLeadsCount ? `${todayLeadsCount}` : null, tone: 'warm', keywords: 'enquiry' },
        { id: 'crm-followups', label: 'Follow-ups', icon: PhoneCall, keywords: 'calls' },
        { id: 'crm-reports', label: 'Counsellor Reports', icon: FileSpreadsheet },
        { id: 'crm-admissions', label: 'Admissions', icon: UserCheck },
        { id: 'crm-students', label: 'Students', icon: GraduationCap },
        { id: 'crm-communication', label: 'Student Chat', icon: MessageCircle, keywords: 'inbox messages' },
        { id: 'crm-broadcast', label: 'WhatsApp Broadcast', icon: Megaphone, keywords: 'announcement' }
      ]
    },
    {
      title: 'ACADEMIC',
      items: [
        { id: 'academic-my-batch', label: 'My Batch', icon: School, badge: 'Web', tone: 'warm' },
        { id: 'academic-courses', label: 'Courses', icon: BookOpen },
        { id: 'academic-modules', label: 'Modules & Lessons', icon: Layers },
        { id: 'academic-batches', label: teacherOnly ? 'My Batches' : 'Batches', icon: CalendarDays, keywords: 'schedule timing' },
        { id: 'academic-trainers', label: 'Trainers / Mentors', icon: Users2 },
        { id: 'academic-attendance', label: 'Attendance', icon: CheckSquare },
        { id: 'academic-assessments', label: 'Tests & Marks', icon: FileText },
        { id: 'academic-progress', label: 'Student Progress', icon: BarChart3 },
        { id: 'academic-certificates', label: 'Certificates', icon: Award },
        { id: 'academic-placements', label: 'Placement & HR', icon: Briefcase }
      ]
    },
    {
      title: 'FINANCE',
      items: [
        { id: 'finance-payments', label: 'Fees & Payments', icon: IndianRupee, keywords: 'dues collect' },
        { id: 'finance-invoices', label: 'Invoices', icon: FileSpreadsheet },
        { id: 'finance-receipts', label: 'Receipts', icon: Receipt },
        { id: 'finance-expenses', label: 'Expenses', icon: Wallet }
      ]
    },
    {
      title: 'WEBSITE CMS',
      items: [
        { id: 'cms-banners', label: 'Hero Banners', icon: Image },
        { id: 'cms-ads', label: 'Ad Banners (Ads)', icon: Megaphone },
        { id: 'cms-placements', label: 'Placement Posters', icon: ImagePlus },
        { id: 'cms-team', label: 'Team & Mentors', icon: Users2 },
        { id: 'cms-courses', label: 'Course Catalog', icon: BookOpen },
        { id: 'cms-settings', label: 'Website Settings', icon: Globe },
        { id: 'cms-seo', label: 'SEO', icon: Search }
      ]
    },
    {
      title: 'ANALYTICS',
      items: [
        { id: 'analytics-reports', label: 'Reports', icon: FileSpreadsheet, keywords: 'download csv' },
        { id: 'analytics-revenue', label: 'Revenue Analytics', icon: PieChart },
        { id: 'analytics-admissions', label: 'Admission Analytics', icon: BarChart3 },
        { id: 'analytics-students', label: 'Student Analytics', icon: GraduationCap },
        { id: 'analytics-counselor', label: 'Counselor Performance', icon: UserCheck2 }
      ]
    },
    {
      title: 'SYSTEM',
      items: [
        { id: 'system-users', label: 'Staff & Access', icon: Users },
        { id: 'system-roles', label: 'Roles & Permissions', icon: Key },
        { id: 'system-branches', label: 'Branches', icon: Building2 },
        { id: 'system-audit', label: 'Audit Logs', icon: FileText, keywords: 'activity log' },
        { id: 'system-security', label: 'Security Center', icon: ShieldAlert, keywords: '2fa' },
        { id: 'system-backup', label: 'Database & Backup', icon: Database },
        { id: 'system-settings', label: 'System Settings', icon: Settings }
      ]
    }
  ];

  const allowed = (id) => (!TAB_MODULES[id] || can(TAB_MODULES[id], 'view')) && !(teacherOnly && TEACHER_HIDDEN.includes(id));
  const sections = navSections
    .map((section) => ({ ...section, items: section.items.filter((item) => allowed(item.id)) }))
    .filter((section) => section.items.length > 0);
  const notifItem = { id: 'notifications', label: 'Notifications', icon: Bell, badge: pending ? (pending > 99 ? '99+' : String(pending)) : null, tone: 'alert' };
  const paletteSections = useMemo(
    () => [...sections, { title: 'INBOX', items: [notifItem] }],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(sections.map((s) => s.items.map((i) => i.id + i.label))), pending]
  );

  // Ctrl/⌘ + K opens the search
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => { if (!rail) setTip(null); }, [rail]);

  const go = (id) => {
    setActiveTab(id);
    setIsOpen(false);
    setTip(null);
  };
  const showTip = (e, label) => {
    if (!rail) return;
    const r = e.currentTarget.getBoundingClientRect();
    setTip({ label, top: r.top + r.height / 2 - 14, left: r.right + 14 });
  };

  const badgeClass = (tone) => (
    tone === 'alert' ? 'bg-[#ef3b3b] text-white'
      : tone === 'live' ? 'bg-emerald-400/90 text-emerald-950'
        : 'bg-[#f59e3b] text-white'
  );

  const renderNav = (item) => {
    const Icon = item.icon;
    const on = activeTab === item.id;
    return (
      <button
        onClick={() => go(item.id)}
        onMouseEnter={(e) => showTip(e, item.label)}
        onMouseLeave={() => setTip(null)}
        aria-label={item.label}
        aria-current={on ? 'page' : undefined}
        className={`group relative w-full flex items-center ${rail ? 'justify-center h-11' : 'gap-3 px-3 h-10'} rounded-2xl text-[13px] font-semibold cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white/70 transition-colors duration-200 ${
          on ? 'text-[#1d1714]' : 'text-white/85 hover:text-white hover:bg-white/10'
        }`}
      >
        {on && (
          <motion.span
            layoutId="sb-active-pill"
            className="absolute inset-0 rounded-2xl bg-white shadow-[0_8px_22px_-10px_rgba(60,20,10,0.55)]"
            transition={{ type: 'spring', stiffness: 420, damping: 36 }}
          />
        )}
        <span className="relative shrink-0">
          <Icon className={`w-[18px] h-[18px] transition-transform duration-300 group-hover:scale-110 ${on ? 'text-[#1d1714]' : ''}`} strokeWidth={on ? 2.4 : 2} />
          {rail && item.badge && (
            <span className={`absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-[3px] rounded-full text-[8.5px] font-bold flex items-center justify-center ring-2 cg-badge-ring ${badgeClass(item.tone)}`}>
              {item.badge.length > 3 ? '•' : item.badge}
            </span>
          )}
        </span>
        {!rail && (
          <>
            <span className="relative flex-1 text-left truncate">{item.label}</span>
            {item.badge && (
              <span className={`relative text-[10px] font-bold min-w-[20px] h-5 px-1.5 rounded-full flex items-center justify-center ${badgeClass(item.tone)}`}>
                {item.badge}
              </span>
            )}
          </>
        )}
      </button>
    );
  };

  const initial = user?.name?.[0]?.toUpperCase() || 'A';

  return (
    <>
      {/* Mobile overlay */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            onClick={() => setIsOpen(false)}
            className="fixed inset-0 bg-[#2a140c]/35 backdrop-blur-[3px] z-40 lg:hidden"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          />
        )}
      </AnimatePresence>

      <motion.aside
        className={`cg-sidebar fixed top-3 left-3 bottom-3 z-50 rounded-[28px] flex flex-col text-white transition-transform duration-500 ease-[cubic-bezier(.22,1,.36,1)] lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-[115%]'
        }`}
        initial={false}
        animate={{ width: rail ? W_RAIL : W_OPEN }}
        transition={{ type: 'spring', stiffness: 260, damping: 32 }}
        aria-label="Main navigation"
      >
        {/* Collapse / expand (desktop) */}
        {isDesktop && setCollapsed && (
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="absolute -right-3.5 top-8 z-10 w-7 h-7 rounded-full bg-white text-[#1d1714] shadow-[0_6px_16px_-6px_rgba(60,20,10,0.6)] flex items-center justify-center cursor-pointer hover:scale-110 active:scale-95 transition-transform"
            aria-label={collapsed ? 'Expand menu' : 'Collapse menu'}
            title={collapsed ? 'Expand menu' : 'Collapse menu'}
          >
            <motion.span animate={{ rotate: collapsed ? 180 : 0 }} transition={{ type: 'spring', stiffness: 300, damping: 22 }} className="flex">
              <ChevronLeft className="w-4 h-4" strokeWidth={2.5} />
            </motion.span>
          </button>
        )}

        {/* Brand */}
        <div className={`shrink-0 flex items-center ${rail ? 'justify-center pt-5 pb-3' : 'gap-3 px-4 pt-5 pb-3'}`}>
          <div className="w-10 h-10 rounded-2xl bg-white shadow-md flex items-center justify-center shrink-0 p-1">
            <img src="/logo.png" alt="Code Guru" className="w-full h-full object-contain rounded-xl" />
          </div>
          {!rail && (
            <motion.div initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3, ease: EASE }} className="min-w-0 flex-1">
              <div className="text-[15px] font-bold leading-tight truncate">Code Guru</div>
              <div className="text-[11px] text-white/70 truncate">Admin workspace</div>
            </motion.div>
          )}
          <button onClick={() => setIsOpen(false)} className="lg:hidden p-1.5 rounded-full text-white/80 hover:bg-white/15 cursor-pointer" aria-label="Close menu">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Ask or search (Ctrl/⌘ K) */}
        <div className={`shrink-0 ${rail ? 'px-0 flex justify-center' : 'px-3'} pb-2`}>
          <button
            onClick={() => setPaletteOpen(true)}
            onMouseEnter={(e) => showTip(e, 'Search (Ctrl K)')}
            onMouseLeave={() => setTip(null)}
            className={`group flex items-center cursor-pointer rounded-2xl bg-black/10 hover:bg-black/15 border border-white/15 transition-colors ${rail ? 'w-12 h-12 justify-center' : 'w-full gap-2.5 pl-1.5 pr-2 h-11'}`}
            aria-label="Ask or search"
          >
            <span className="w-8 h-8 rounded-full cg-orb shrink-0" />
            {!rail && (
              <>
                <span className="flex-1 text-left text-[13px] text-white/80 truncate">Ask or search…</span>
                <kbd className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-white/20 text-white/90">Ctrl K</kbd>
              </>
            )}
          </button>
        </div>

        {/* Nav */}
        <LayoutGroup id="sidebar">
          <nav className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden cg-scroll ${rail ? 'px-3' : 'px-3'} py-1 flex flex-col gap-3`}>
            {sections.map((section) => (
              <div key={section.title} className="flex flex-col gap-0.5">
                {rail ? (
                  <div className="mx-auto my-1 w-6 h-px bg-white/25" />
                ) : (
                  <span className="px-3 pt-1 pb-1 text-[10px] font-bold tracking-[0.14em] text-white/55">{section.title}</span>
                )}
                {section.items.map((item) => <React.Fragment key={item.id}>{renderNav(item)}</React.Fragment>)}
              </div>
            ))}
          </nav>

          {/* Footer: notifications + user */}
          <div className="shrink-0 px-3 pt-2 pb-3 border-t border-white/15 mt-1 flex flex-col gap-1.5">
            {renderNav(notifItem)}
            <div className={`flex items-center ${rail ? 'flex-col gap-2 pt-1' : 'gap-2.5 px-1.5 py-1.5'} rounded-2xl`}>
              <div className="relative shrink-0" title={user?.name || ''}>
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-amber-200 via-rose-300 to-rose-500 ring-2 ring-white/70 text-[#3b1d12] font-bold text-sm flex items-center justify-center">
                  {initial}
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 ring-2 cg-badge-ring" />
              </div>
              {!rail && (
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold truncate">{user?.name || 'Super Admin'}</div>
                  <div className="text-[11px] text-white/65 truncate">
                    {user?.access?.roleName || user?.role || 'Staff'}{user?.branchCode ? ` · ${user.branchCode}` : ''}
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={logout}
                onMouseEnter={(e) => showTip(e, 'Logout')}
                onMouseLeave={() => setTip(null)}
                className="w-9 h-9 rounded-full flex items-center justify-center text-white/85 hover:text-white hover:bg-red-500/80 transition-colors cursor-pointer shrink-0"
                title="Logout"
                aria-label="Logout"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </LayoutGroup>
      </motion.aside>

      <RailTip tip={rail ? tip : null} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} sections={paletteSections} onPick={go} />
    </>
  );
}
