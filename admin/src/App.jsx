import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import Sidebar from './components/Sidebar';
import Topbar from './components/Topbar';
import LoginView from './views/LoginView';
import GlassDashboardView from './views/GlassDashboardView';
import VisitorsView from './views/VisitorsView';
import LeadsView from './views/LeadsView';
import NotificationsView from './views/NotificationsView';
import ProtectedRoute from './components/ProtectedRoute';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';

// Website CMS Views
import BannersManagerView from './views/BannersManagerView';
import AdsManagerView from './views/AdsManagerView';
import PlacementsManagerView from './views/PlacementsManagerView';
import TeamManagerView from './views/TeamManagerView';
import CoursesManagerView from './views/CoursesManagerView';
import SettingsView from './views/SettingsView';

// CRM Views
import { FollowUpsView, StudentsView } from './views/CrmViews';
import { BroadcastView } from './views/MessagingViews';

// Academic Views
import { AcademicMyBatchView, ModulesLessonsView } from './views/AcademicViews';
import { AssessmentsView, StudentProgressView, TeacherHomeView } from './views/TeachingViews';
import { SalaryView, MySalaryCard } from './views/SalaryViews';

// Portal modules (real data)
import { AdmissionsView } from './views/AdmissionViews';
import { CounsellorReportsView } from './views/CounsellorReportsView';
import { DailyReportsView } from './views/DailyReportsView';
import { StaffAttendanceView, StaffAttendanceReminder } from './views/StaffAttendanceView';
import { BatchesView } from './views/BatchViews';
import { AttendanceView } from './views/AttendanceViews';
import { CertificatesView } from './views/CertificateViews';
import { PlacementRecordsView } from './views/PlacementViews';
import { ChatInboxView } from './views/ChatViews';

// Finance Views
import { FeesPaymentsView, InvoicesView, ReceiptsView, ExpensesView } from './views/FinanceViews';

// CMS Extra Views
import { WebsiteSettingsView, SeoSettingsView } from './views/CmsExtraViews';

// Analytics Views
import {
  ReportsView, RevenueAnalyticsView, AdmissionAnalyticsView,
  StudentAnalyticsView, CounselorPerformanceView
} from './views/AnalyticsViews';

// System Views
import { SecurityCenterView, DatabaseBackupView } from './views/SystemViews';

// Phase 2: branches, staff, roles, audit
import { StaffAccessView, RolesView, BranchesView, AuditLogsView, NoAccessView } from './views/AccessViews';
import IdCardsView from './views/IdCardsView';
import { TAB_MODULES } from './config/tabAccess';

import { useLeadsController } from './controllers/useLeadsController';

function AdminMainApp() {
  const { isAuthenticated, can, user } = useAuth();
  const [activeTab, setActiveTab] = useState('dashboard');

  // A different person logging in starts on the dashboard, not the last person's tab
  const sessionOwner = user?.email || '';
  useEffect(() => { setActiveTab('dashboard'); }, [sessionOwner]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Desktop rail: collapsed or open (remembered on this computer)
  const [sidebarCollapsed, setSidebarCollapsedState] = useState(() => {
    try { return localStorage.getItem('cg_sidebar_collapsed') === '1'; } catch { return false; }
  });
  const setSidebarCollapsed = (v) => {
    setSidebarCollapsedState(v);
    try { localStorage.setItem('cg_sidebar_collapsed', v ? '1' : '0'); } catch { /* ignore */ }
  };
  // Opening reveal plays once per browser tab session
  const [introDone] = useState(() => { try { return sessionStorage.getItem('cg_intro') === '1'; } catch { return true; } });
  useEffect(() => { try { sessionStorage.setItem('cg_intro', '1'); } catch { /* ignore */ } }, []);

  const {
    leads,
    stats,
    searchQuery,
    setSearchQuery,
    deleteModalLead,
    setDeleteModalLead,
    loadData,
    handleUpdateStatus,
    handleDeleteLead,
    confirmDeleteLead,
    handleAddLead
  } = useLeadsController(isAuthenticated && can('leads', 'view'));

  // Tabs the logged-in staff member's role does not include
  const tabModule = TAB_MODULES[activeTab];
  const tabAllowed = !tabModule || can(tabModule, 'view');


  if (!isAuthenticated) {
    return <LoginView />;
  }

  return (
    <ProtectedRoute>
      <div className="relative min-h-screen text-slate-800 dark:text-slate-100 transition-colors duration-200">

        {/* Warm blurred "room" behind the glass */}
        <div className="cg-room" aria-hidden="true">
          <span className="cg-blob b1" style={{ width: '38vw', height: '38vw', left: '-6vw', top: '-8vw' }} />
          <span className="cg-blob b2" style={{ width: '30vw', height: '30vw', right: '-4vw', top: '10vh', animationDelay: '-7s' }} />
          <span className="cg-blob b3" style={{ width: '34vw', height: '34vw', left: '30vw', bottom: '-12vw', animationDelay: '-14s' }} />
        </div>

        {/* SIDEBAR NAVIGATION (glass, collapsible) */}
        <Sidebar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          isOpen={sidebarOpen}
          setIsOpen={setSidebarOpen}
          todayLeadsCount={stats.todayCount}
          totalLeadsCount={stats.totalLeads}
          collapsed={sidebarCollapsed}
          setCollapsed={setSidebarCollapsed}
        />

        {/* MAIN CONTENT AREA: one big glass panel */}
        <div
          className="relative min-w-0 lg:pl-[var(--sb)] transition-[padding] duration-500 ease-[cubic-bezier(.22,1,.36,1)]"
          style={{ '--sb': sidebarCollapsed ? '108px' : '284px' }}
        >
          <motion.div
            className="relative m-2 sm:m-3 lg:ml-0 rounded-[32px] min-h-[calc(100vh-24px)] flex flex-col"
            initial={introDone ? false : { opacity: 0, scale: 0.97, clipPath: 'circle(8% at 50% 40%)' }}
            animate={{ opacity: 1, scale: 1, clipPath: 'circle(150% at 50% 40%)', transitionEnd: { clipPath: 'none' } }}
            transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
          >
            {/* glass layer is a sibling, not a parent, so modals inside views stay fixed to the window */}
            <div className="absolute inset-0 rounded-[32px] cg-glass pointer-events-none" aria-hidden="true" />

          <div className="relative cg-content flex-1 flex flex-col min-w-0">
          {/* TOPBAR HEADER */}
          <Topbar
            onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            todayLeadsCount={stats.todayCount}
            onRefresh={loadData}
          />

          {/* DYNAMIC VIEW ROUTER */}
          <main className="flex-1 px-3 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-6 sm:pb-8 max-w-[1440px] w-full mx-auto">
            {activeTab !== 'staff-attendance' && <StaffAttendanceReminder onOpen={() => setActiveTab('staff-attendance')} />}
            <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10, filter: 'blur(14px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }}
              exit={{ opacity: 0, y: -6, filter: 'blur(14px)' }}
              transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            >
            {!tabAllowed ? <NoAccessView /> : (<>
            {/* 1. MAIN */}
            {activeTab === 'dashboard' && !user?.access?.isOwner && <MySalaryCard onOpen={() => setActiveTab('salary')} />}
            {activeTab === 'salary' && <SalaryView />}
            {activeTab === 'dashboard' && user?.access?.ownBatchesOnly && !user?.access?.isOwner && <TeacherHomeView onOpen={setActiveTab} />}
            {activeTab === 'dashboard' && !(user?.access?.ownBatchesOnly && !user?.access?.isOwner) && (
              <GlassDashboardView
                leads={leads}
                stats={stats}
                searchQuery={searchQuery}
                onUpdateStatus={handleUpdateStatus}
                onDeleteLead={handleDeleteLead}
                onNavigateToLeads={() => setActiveTab('leads')}
                onNavigate={setActiveTab}
              />
            )}
            {activeTab === 'daily-reports' && <DailyReportsView />}
            {activeTab === 'staff-attendance' && <StaffAttendanceView />}
            {activeTab === 'visitors' && <VisitorsView />}
            {activeTab === 'id-cards' && <IdCardsView />}
            {activeTab === 'notifications' && <NotificationsView onNavigate={setActiveTab} />}

            {/* 2. CRM */}
            {activeTab === 'leads' && (
              <LeadsView
                leads={leads}
                searchQuery={searchQuery}
                onUpdateStatus={handleUpdateStatus}
                onDeleteLead={handleDeleteLead}
                onAddLead={handleAddLead}
                onNavigate={setActiveTab}
              />
            )}
            {activeTab === 'crm-followups' && (
              <FollowUpsView
                leads={leads}
                onUpdateStatus={handleUpdateStatus}
                onReload={loadData}
              />
            )}
            {activeTab === 'crm-reports' && <CounsellorReportsView />}
            {activeTab === 'crm-admissions' && <AdmissionsView leads={leads} />}
            {activeTab === 'crm-students' && <StudentsView />}
            {activeTab === 'crm-communication' && <ChatInboxView />}
            {activeTab === 'crm-broadcast' && <BroadcastView />}

            {/* 3. ACADEMIC */}
            {activeTab === 'academic-my-batch' && <AcademicMyBatchView />}
            {activeTab === 'academic-courses' && <CoursesManagerView />}
            {activeTab === 'academic-modules' && <ModulesLessonsView />}
            {activeTab === 'academic-batches' && <BatchesView />}
            {activeTab === 'academic-trainers' && <TeamManagerView />}
            {activeTab === 'academic-attendance' && <AttendanceView />}
            {activeTab === 'academic-assessments' && <AssessmentsView />}
            {activeTab === 'academic-progress' && <StudentProgressView />}
            {activeTab === 'academic-certificates' && <CertificatesView />}
            {activeTab === 'academic-placements' && <PlacementRecordsView />}

            {/* 4. FINANCE */}
            {activeTab === 'finance-payments' && <FeesPaymentsView />}
            {activeTab === 'finance-invoices' && <InvoicesView />}
            {activeTab === 'finance-receipts' && <ReceiptsView />}
            {activeTab === 'finance-expenses' && <ExpensesView />}

            {/* 5. WEBSITE CMS */}
            {activeTab === 'cms-banners' && <BannersManagerView />}
            {activeTab === 'cms-ads' && <AdsManagerView />}
            {activeTab === 'cms-placements' && <PlacementsManagerView />}
            {activeTab === 'cms-team' && <TeamManagerView />}
            {activeTab === 'cms-courses' && <CoursesManagerView />}
            {activeTab === 'cms-settings' && <WebsiteSettingsView />}
            {activeTab === 'cms-seo' && <SeoSettingsView />}

            {/* 6. ANALYTICS */}
            {activeTab === 'analytics-reports' && <ReportsView />}
            {activeTab === 'analytics-revenue' && <RevenueAnalyticsView />}
            {activeTab === 'analytics-admissions' && <AdmissionAnalyticsView />}
            {activeTab === 'analytics-students' && <StudentAnalyticsView />}
            {activeTab === 'analytics-counselor' && <CounselorPerformanceView />}

            {/* 7. SYSTEM */}
            {activeTab === 'system-users' && <StaffAccessView />}
            {activeTab === 'system-roles' && <RolesView />}
            {activeTab === 'system-branches' && <BranchesView />}
            {activeTab === 'system-audit' && <AuditLogsView />}
            {activeTab === 'system-security' && <SecurityCenterView />}
            {activeTab === 'system-backup' && <DatabaseBackupView />}
            {activeTab === 'system-settings' && <SettingsView />}
            </>)}
            </motion.div>
            </AnimatePresence>
          </main>
          </div>
          </motion.div>
        </div>

        {/* DELETE MODAL */}
        {deleteModalLead && createPortal(
          <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md animate-fade-in select-none">
            <div className="bg-white rounded-3xl p-6 sm:p-7 max-w-md w-full border border-slate-100 shadow-2xl flex flex-col gap-5 animate-modal-slide-up">
              
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-100 text-rose-600 flex items-center justify-center shrink-0 shadow-xs">
                  <DeleteOutlineIcon className="!w-6 !h-6" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-slate-900 leading-tight font-heading">
                    Delete Lead Confirmation
                  </h3>
                  <p className="text-xs font-semibold text-slate-500">
                    Action cannot be undone
                  </p>
                </div>
              </div>

              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 flex flex-col gap-2">
                <p className="text-xs font-semibold text-slate-600">
                  Are you sure you want to permanently delete this student inquiry record from the server database?
                </p>

                {deleteModalLead.name && (
                  <div className="pt-2.5 border-t border-slate-200 flex flex-col gap-1.5 text-xs font-bold text-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 font-medium">Student Name:</span>
                      <span className="text-blue-600 font-extrabold">{deleteModalLead.name}</span>
                    </div>
                    {deleteModalLead.phone && (
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 font-medium">Phone Number:</span>
                        <span className="text-slate-900 font-mono">+91 {deleteModalLead.phone}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  onClick={() => setDeleteModalLead(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold transition-all cursor-pointer border border-slate-200"
                >
                  Cancel
                </button>

                <button
                  onClick={confirmDeleteLead}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-md transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <DeleteOutlineIcon className="!w-4 !h-4" />
                  <span>Yes, Delete Lead</span>
                </button>
              </div>

            </div>
          </div>,
          document.body
        )}

      </div>
    </ProtectedRoute>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AdminMainApp />
      </AuthProvider>
    </ThemeProvider>
  );
}
