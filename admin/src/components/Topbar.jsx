import React, { useState, useEffect, useRef } from 'react';
import MenuIcon from '@mui/icons-material/Menu';
import SearchIcon from '@mui/icons-material/Search';
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone';
import RefreshIcon from '@mui/icons-material/Refresh';
import LogoutIcon from '@mui/icons-material/Logout';
import PublicIcon from '@mui/icons-material/Public';
import MarkEmailReadIcon from '@mui/icons-material/MarkEmailRead';
import CloseIcon from '@mui/icons-material/Close';
import PersonIcon from '@mui/icons-material/Person';
import LocationOnIcon from '@mui/icons-material/LocationOn';
import { Sun, Moon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { leadModel } from '../models/leadModel';
import ThemeDots from './glass/ThemeDots';

export default function Topbar({ onToggleSidebar, searchQuery, setSearchQuery, todayLeadsCount, onRefresh }) {
  const { user, logout, can } = useAuth();
  const canSeeLeads = can ? can('leads', 'view') : true;
  const { theme, toggleTheme } = useTheme();
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [notifFilter, setNotifFilter] = useState('all'); // all, visitor, lead
  const [notifications, setNotifications] = useState([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showRefreshToast, setShowRefreshToast] = useState(false);
  const notifRef = useRef(null);

  useEffect(() => {
    let isMounted = true;
    if (!canSeeLeads) { setNotifications([]); return () => { isMounted = false; }; }
    const fetchRealData = async () => {
      try {
        const leadsData = await leadModel.getLeads();
        if (!isMounted) return;
        const leadsList = Array.isArray(leadsData) ? leadsData : (leadsData?.leads || []);
        const mapped = leadsList.slice(0, 15).map((l, idx) => ({
          id: l._id || l.id || `lead-${idx}`,
          type: 'lead',
          title: 'Student Lead Inquiry',
          message: `${l.name || 'Anonymous'} (${l.phone || l.email || 'No contact'}) inquired for ${l.courseInterest || l.course || 'Course'}.`,
          city: l.location || l.city || 'Campus',
          time: l.createdAt ? new Date(l.createdAt).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }) : 'Recent',
          isUnread: l.status === 'New'
        }));
        setNotifications(mapped);
      } catch (err) {
        console.error("Failed to fetch topbar notifications:", err);
      }
    };
    fetchRealData();
    return () => { isMounted = false; };
  }, [canSeeLeads]);

  const handleRefreshClick = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);

    if (typeof onRefresh === 'function') {
      try {
        await onRefresh();
      } catch (err) {
        console.error("Refresh error:", err);
      }
    }

    // Broadcast global refresh event across all admin modules
    window.dispatchEvent(new CustomEvent('codeguru_refresh_all'));
    window.dispatchEvent(new Event('storage'));

    setShowRefreshToast(true);

    setTimeout(() => {
      setIsRefreshing(false);
    }, 800);

    setTimeout(() => {
      setShowRefreshToast(false);
    }, 2500);
  };

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setIsNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Listen for live student lead additions
  useEffect(() => {
    const handleNewLead = (e) => {
      const detail = e.detail;
      if (detail && detail.name) {
        const newNotif = {
          id: `lead-${Date.now()}`,
          type: 'lead',
          title: '⚡ Live Student Lead Submission!',
          message: `${detail.name} (+91 ${detail.phone}) submitted an inquiry for ${detail.course}.`,
          city: detail.location || 'Ayodhya, UP',
          time: 'Just now',
          isUnread: true
        };
        setNotifications(prev => [newNotif, ...prev]);
      }
    };

    window.addEventListener('codeguru_lead_added', handleNewLead);
    return () => window.removeEventListener('codeguru_lead_added', handleNewLead);
  }, []);

  const unreadCount = notifications.filter(n => n.isUnread).length;

  const handleMarkAllRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, isUnread: false })));
  };

  const filteredNotifs = notifications.filter(n => {
    if (notifFilter === 'visitor') return n.type === 'visitor';
    if (notifFilter === 'lead') return n.type === 'lead';
    return true;
  });

  return (
    <header className="h-16 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30 rounded-t-[32px] bg-white/20 dark:bg-black/10 backdrop-blur-xl border-b border-white/40 dark:border-white/10 transition-colors duration-200">
      
      {/* LEFT: HAMBURGER & SEARCH INPUT */}
      <div className="flex items-center gap-3 flex-1 max-w-md">
        <button
          onClick={onToggleSidebar}
          className="lg:hidden p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          title="Toggle Navigation Menu"
        >
          <MenuIcon className="!w-5 !h-5" />
        </button>

        <div className="relative w-full max-w-sm">
          <SearchIcon className="!w-4 !h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search leads, student names, courses..."
            className="w-full pl-9 pr-4 py-2.5 bg-white/55 dark:bg-white/10 border border-white/60 dark:border-white/10 rounded-full text-xs font-semibold text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:bg-white/80 dark:focus:bg-white/15 transition-all shadow-2xs"
          />
        </div>
      </div>

      {/* RIGHT: ACTION ICONS & USER PROFILE */}
      <div className="flex items-center gap-2 sm:gap-3">

        {/* Colour theme (whole admin flows to the picked colour) */}
        <ThemeDots className="hidden md:flex" />

        {/* Live Realtime Sync Status Badge */}
        <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/90 dark:border-emerald-800/80 text-emerald-700 dark:text-emerald-300 text-[11px] font-black shadow-2xs select-none">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Live Sync</span>
        </div>

        {/* Dark Mode Toggle Button */}
        <button
          onClick={toggleTheme}
          className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-amber-500 dark:hover:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent hover:border-slate-200 dark:hover:border-slate-700 transition-all duration-200 cursor-pointer flex items-center justify-center active:scale-95 group"
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label="Toggle Dark Mode"
        >
          {theme === 'dark' ? (
            <Sun className="w-4.5 h-4.5 text-amber-400 transition-transform duration-300 group-hover:rotate-45" />
          ) : (
            <Moon className="w-4.5 h-4.5 text-slate-600 dark:text-slate-400 transition-transform duration-300 group-hover:-rotate-12" />
          )}
        </button>

        {/* Refresh Leads & Admin Data Button */}
        <div className="relative">
          <button
            onClick={handleRefreshClick}
            disabled={isRefreshing}
            className={`p-2 rounded-xl transition-all duration-200 cursor-pointer flex items-center justify-center border border-transparent ${
              isRefreshing
                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800 scale-105 shadow-sm ring-2 ring-blue-500/20'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 hover:border-slate-200 dark:hover:border-slate-700 active:scale-95'
            }`}
            title="Refresh Admin Data & Sync"
          >
            <RefreshIcon className={`!w-4.5 !h-4.5 transition-transform duration-500 ${isRefreshing ? 'animate-spin text-blue-600 dark:text-blue-400' : ''}`} />
          </button>

          {/* Refresh Success Toast Badge */}
          {showRefreshToast && (
            <div className="absolute right-0 top-11 whitespace-nowrap bg-slate-900/95 dark:bg-slate-800 text-white text-[11px] font-bold px-3 py-1.5 rounded-xl shadow-xl flex items-center gap-1.5 z-50 animate-fade-in border border-slate-700/80 backdrop-blur-md">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>Admin Refreshed & Synced! ⚡</span>
            </div>
          )}
        </div>

        <div className="h-6 w-[1px] bg-slate-200 dark:bg-slate-800 mx-1 hidden sm:block" />

        {/* Admin User Info Badge & Quick Logout */}
        <div className="flex items-center gap-2 pl-1">
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-amber-300 via-rose-400 to-blue-500 text-white font-black text-xs flex items-center justify-center shadow-xs">
            {user?.name?.[0] || 'A'}
          </div>
          
          <div className="hidden sm:flex flex-col text-left">
            <span className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-none">
              {user?.name || 'Super Admin'}
            </span>
            <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 leading-tight">
              ● Online
            </span>
          </div>

          <button
            onClick={logout}
            className="ml-1 px-3.5 py-1.5 rounded-full bg-[#1d1714] hover:bg-red-600 active:bg-red-800 text-white text-xs font-bold transition-all shadow-xs hover:shadow flex items-center gap-1.5 cursor-pointer active:scale-95"
            title="Logout"
          >
            <LogoutIcon className="!w-3.5 !h-3.5 text-white" />
            <span className="hidden md:inline">Logout</span>
          </button>
        </div>

      </div>

    </header>
  );
}

