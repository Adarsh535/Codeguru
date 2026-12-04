import React from 'react';
import { 
  LayoutDashboard, Bell, Users, PhoneCall, UserCheck, GraduationCap, 
  MessageSquare, BookOpen, Layers, Calendar, UserCheck2, CheckSquare, 
  Award, FileText, DollarSign, Receipt, RefreshCw, Image, ImagePlus, 
  Users2, Globe, Search, BarChart3, TrendingUp, Shield, 
  Key, ShieldAlert, Database, Settings, LogOut, X, ChevronRight, FileSpreadsheet,
  Megaphone, School, Building2
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { TAB_MODULES } from '../config/tabAccess';

export default function Sidebar({ activeTab, setActiveTab, isOpen, setIsOpen, todayLeadsCount, totalLeadsCount }) {
  const { user, logout, can } = useAuth();

  const navSections = [
    {
      title: 'MAIN',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'visitors', label: 'Visitors', icon: Globe, badge: 'Live', badgeColor: 'bg-emerald-500' },
        { id: 'notifications', label: 'Notifications', icon: Bell, badge: '5 New', badgeColor: 'bg-rose-500' }
      ]
    },
    {
      title: 'CRM',
      items: [
        { id: 'leads', label: 'Lead Inquiries', icon: Users, badge: todayLeadsCount ? `${todayLeadsCount} Today` : null, badgeColor: 'bg-emerald-500' },
        { id: 'crm-followups', label: 'Follow-ups', icon: PhoneCall },
        { id: 'crm-admissions', label: 'Admissions', icon: UserCheck },
        { id: 'crm-students', label: 'Students', icon: GraduationCap },
        { id: 'crm-communication', label: 'Communication', icon: MessageSquare }
      ]
    },
    {
      title: 'ACADEMIC',
      items: [
        { id: 'academic-my-batch', label: 'My Batch', icon: School, badge: 'Frontend', badgeColor: 'bg-orange-500' },
        { id: 'academic-courses', label: 'Courses', icon: BookOpen },
        { id: 'academic-modules', label: 'Modules & Lessons', icon: Layers },
        { id: 'academic-batches', label: 'Batches', icon: Calendar },
        { id: 'academic-trainers', label: 'Trainers / Mentors', icon: Users2 },
        { id: 'academic-attendance', label: 'Attendance', icon: CheckSquare },
        { id: 'academic-assessments', label: 'Tests & Assessments', icon: FileText },
        { id: 'academic-progress', label: 'Student Progress', icon: BarChart3 },
        { id: 'academic-certificates', label: 'Certificates', icon: Award }
      ]
    },
    {
      title: 'FINANCE',
      items: [
        { id: 'finance-payments', label: 'Fees & Payments', icon: DollarSign },
        { id: 'finance-invoices', label: 'Invoices', icon: FileSpreadsheet },
        { id: 'finance-receipts', label: 'Receipts', icon: Receipt },
        { id: 'finance-refunds', label: 'Refunds', icon: RefreshCw }
      ]
    },
    {
      title: 'WEBSITE CMS',
      items: [
        { id: 'cms-banners', label: 'Hero Banners', icon: Image },
        { id: 'cms-ads', label: 'Ad Banners (Ads)', icon: Megaphone, badge: 'Dynamic', badgeColor: 'bg-blue-600' },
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
        { id: 'analytics-reports', label: 'Reports', icon: FileSpreadsheet },
        { id: 'analytics-revenue', label: 'Revenue Analytics', icon: TrendingUp },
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
        { id: 'system-audit', label: 'Audit Logs', icon: FileText },
        { id: 'system-security', label: 'Security Center', icon: ShieldAlert },
        { id: 'system-backup', label: 'Database & Backup', icon: Database },
        { id: 'system-settings', label: 'System Settings', icon: Settings }
      ]
    }
  ];

  return (
    <>
      {/* Mobile Overlay */}
      {isOpen && (
        <div 
          onClick={() => setIsOpen(false)} 
          className="fixed inset-0 bg-slate-950/40 backdrop-blur-xs z-40 lg:hidden"
        />
      )}

      <aside 
        className={`fixed top-0 left-0 bottom-0 h-screen max-h-screen z-50 w-64 bg-white dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-800 flex flex-col transition-transform duration-300 ease-in-out lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        } shadow-sm lg:shadow-none`}
      >
        {/* TOP BRAND LOGO HEADER */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 p-0.5 shadow-2xs flex items-center justify-center shrink-0">
              <img src="/logo.png" alt="CodeGuru Icon" className="w-full h-full object-contain rounded-full" />
            </div>
            <div className="flex flex-col min-w-0">
              <img src="/brand-text-logo.png" alt="CODE GURRU" className="h-4.5 w-auto object-contain object-left dark:brightness-110" />
              <span className="text-[9px] font-black tracking-widest text-indigo-600 dark:text-indigo-400 uppercase mt-0.5">
                Admin Panel
              </span>
            </div>
          </div>
          
          {/* Close button for mobile */}
          <button 
            onClick={() => setIsOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* NAVIGATION LINKS LIST (SCROLLABLE) */}
        <nav className="flex-1 min-h-0 p-3.5 flex flex-col gap-5 overflow-y-auto scrollbar-thin">
          {navSections
            .map((section) => ({ ...section, items: section.items.filter((item) => !TAB_MODULES[item.id] || can(TAB_MODULES[item.id], 'view')) }))
            .filter((section) => section.items.length > 0)
            .map((section, idx) => (
            <div key={idx} className="flex flex-col gap-1">
              <span className="px-3 text-[10px] font-extrabold tracking-wider text-slate-400 dark:text-slate-500 uppercase">
                {section.title}
              </span>

              {section.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;

                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setIsOpen(false);
                    }}
                    className={`w-full px-3 py-2 rounded-xl font-semibold text-xs transition-all duration-150 flex items-center justify-between group cursor-pointer ${
                      isActive
                        ? 'bg-blue-50/90 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 font-extrabold shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon className={`w-4 h-4 transition-colors ${
                        isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300'
                      }`} />
                      <span>{item.label}</span>
                    </div>

                    <div className="flex items-center gap-1">
                      {item.badge && (
                        <span className={`text-[9px] font-extrabold text-white px-2 py-0.2 rounded-full ${item.badgeColor || 'bg-blue-600'}`}>
                          {item.badge}
                        </span>
                      )}
                      {isActive && <ChevronRight className="w-3.5 h-3.5 text-blue-600" />}
                    </div>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* BOTTOM USER PROFILE CARD & LOGOUT BUTTON (PINNED AT BOTTOM) */}
        <div className="p-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 flex flex-col gap-2 shrink-0">
          <div className="flex items-center gap-2.5 p-2 rounded-xl bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700 shadow-2xs">
            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 text-white font-bold text-xs flex items-center justify-center shrink-0 uppercase">
              {user?.name?.[0]?.toUpperCase() || 'A'}
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                {user?.name || 'Super Admin'}
              </span>
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate">
                {user?.access?.roleName || user?.role || 'Staff'}{user?.branchCode ? ` · ${user.branchCode}` : ''}
              </span>
            </div>
          </div>

          {/* DEDICATED RED LOGOUT BUTTON */}
          <button
            type="button"
            onClick={logout}
            className="w-full py-2 px-3 rounded-xl bg-red-600 hover:bg-red-700 active:bg-red-800 text-white text-xs font-bold shadow-xs hover:shadow transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98"
            title="Logout from Admin"
          >
            <LogOut className="w-4 h-4 text-white" />
            <span>Logout</span>
          </button>
        </div>

      </aside>
    </>
  );
}
