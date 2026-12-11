'use client';

import React from 'react';
import { Home, BookOpen, Phone, Layers, User } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function BottomNav({ 
  activeTab: externalActiveTab, 
  setActiveTab: externalSetActiveTab, 
  onOpenContactModal,
  onOpenOtpSheet,
  user
}) {
  const pathname = usePathname();

  const getTabFromPathname = (path) => {
    if (!path || path === '/') return 'home';
    if (path.startsWith('/courses')) return 'courses';
    if (path.startsWith('/services')) return 'services';
    if (path.startsWith('/placements')) return 'placements';
    if (path.startsWith('/my-batch')) return 'my-batch';
    if (path.startsWith('/profile')) return 'profile';
    return 'home';
  };

  const currentTab = getTabFromPathname(pathname);

  const handleNavClick = (e, item) => {
    e.stopPropagation();
    if (externalSetActiveTab) {
      externalSetActiveTab(item.id);
    }
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  };

  const handleCallClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (onOpenOtpSheet) {
      onOpenOtpSheet();
    } else if (onOpenContactModal) {
      onOpenContactModal();
    }
  };

  const navItems = [
    {
      id: 'home',
      label: 'Home',
      icon: Home,
      route: '/'
    },
    {
      id: 'courses',
      label: 'Courses',
      icon: BookOpen,
      route: '/courses'
    },
    {
      id: 'center-call',
      label: user ? 'Account' : 'Login',
      isCenter: true
    },
    {
      id: 'services',
      label: 'Services',
      icon: Layers,
      route: '/services'
    },
    {
      id: 'profile',
      label: 'Profile',
      icon: User,
      route: '/profile'
    }
  ];

  return (
    <div className="fixed bottom-0 left-0 right-0 w-full sm:hidden z-50 px-3 pb-[max(8px,env(safe-area-inset-bottom))] select-none pointer-events-none" suppressHydrationWarning>
      <div className="pointer-events-auto h-[64px] rounded-[24px] px-2.5 max-w-md mx-auto bg-gradient-to-b from-[#1c1c1e] to-black border border-white/10 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_18px_36px_-14px_rgba(0,0,0,0.6)]">
      <div className="flex justify-between items-center h-full relative max-w-md mx-auto">
        {navItems.map((item) => {
          if (item.isCenter) {
            return (
              <div key={item.id} className="relative flex flex-col items-center justify-center w-12 h-full pointer-events-none z-20">
                <div
                  className="absolute -top-[22px] w-[58px] h-[58px] bg-gradient-to-b from-white to-slate-100 rounded-full flex items-center justify-center z-20 ring-1 ring-slate-900/5 pointer-events-auto"
                  style={{ boxShadow: 'inset 0 1px 0 #fff, 0 6px 14px -6px rgba(15,23,42,0.28)' }}
                >
                  <button
                    type="button"
                    suppressHydrationWarning
                    onClick={handleCallClick}
                    className="relative cg-btn-3d w-[46px] h-[46px] rounded-full flex items-center justify-center cursor-pointer touch-manipulation"
                    style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -2px 0 rgba(0,0,0,0.08), 0 3px 0 var(--cg-orange-lip), 0 6px 14px -6px rgba(234,88,12,0.45)' }}
                    title={user ? 'My Account' : 'Instant Login / Inquiry'}
                  >
                    <Phone className="w-5 h-5 fill-white stroke-none rotate-[10deg]" />
                  </button>
                </div>
              </div>
            );
          }

          const isActive = currentTab === item.id;
          const IconComponent = item.icon;

          return (
            <Link
              key={item.id}
              href={item.route}
              prefetch={true}
              scroll={true}
              onClick={(e) => handleNavClick(e, item)}
              className="relative flex flex-col items-center justify-center flex-1 max-w-[72px] h-full z-30 group transition-transform active:scale-90 cursor-pointer touch-manipulation"
            >
              <div
                className={`relative flex items-center justify-center transition-all duration-300 mb-0.5 ${
                  isActive ? 'text-orange-400 -translate-y-0.5' : 'text-slate-500 group-hover:text-slate-300'
                }`}
              >
                <div
                  className={`absolute w-10 h-8 rounded-xl bg-orange-500/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_4px_10px_-4px_rgba(234,88,12,0.5)] ring-1 ring-orange-400/30 transition-all duration-300 ${
                    isActive ? 'scale-100 opacity-100' : 'scale-0 opacity-0'
                  }`}
                />
                <IconComponent className={`relative z-10 ${isActive ? 'stroke-[2.5px]' : 'stroke-[2px]'}`} width={22} height={22} />
              </div>
              <span
                className={`text-[11px] mt-0.5 transition-all duration-300 font-semibold tracking-tight ${
                  isActive ? 'text-orange-400 font-bold' : 'text-slate-500 group-hover:text-slate-300'
                }`}
              >
                {item.label}
              </span>
              <div
                className={`hidden ${
                  isActive ? 'scale-100 opacity-100' : 'scale-0 opacity-0'
                }`}
              />
            </Link>
          );
        })}
      </div>
      </div>
    </div>
  );
}

