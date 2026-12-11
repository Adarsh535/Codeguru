'use client';

import React, { useState, useEffect } from 'react';
import { MapPin, LogIn, UserPlus, User, BookOpen, Layers, GraduationCap, School } from 'lucide-react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';

import { getApiBase, apiFetch } from '../../models/apiClient';
import { getCachedStudent } from '../../utils/studentSession';

export default function Navbar({
  selectedLocation,
  onOpenLocationModal,
  onOpenContactModal,
  onOpenInquiryModal,
  onOpenLogin,
  onOpenRegister,
  setActiveTab
}) {
  const [user, setUser] = useState(null);
  const [showMyBatch, setShowMyBatch] = useState(true);
  const [photoUrl, setPhotoUrl] = useState('');
  const router = useRouter();
  const pathname = usePathname();

  const checkUser = () => {
    setUser(getCachedStudent());
  };

  // Student's own photo (uploaded on My Batch), shown in this profile badge too
  useEffect(() => {
    if (!user) {
      setPhotoUrl('');
      return;
    }
    let alive = true;
    let url = '';
    apiFetch('/portal/me/photo')
      .then(async (res) => {
        if (!alive) return;
        if (res.status === 404 || !res.ok) return;
        url = URL.createObjectURL(await res.blob());
        if (alive) setPhotoUrl(url);
        else URL.revokeObjectURL(url);
      })
      .catch(() => {});
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.studentId, user?.phone]);

  const fetchSettings = () => {
    try {
      fetch(`${getApiBase()}/settings`)
        .then(res => res.json())
        .then(data => {
          if (data && data.success && data.data && data.data.showMyBatchNav !== undefined) {
            setShowMyBatch(Boolean(data.data.showMyBatchNav));
          }
        })
        .catch(() => {});
    } catch (e) {}
  };

  useEffect(() => {
    checkUser();
    fetchSettings();

    window.addEventListener('storage', checkUser);
    window.addEventListener('codeguru_user_updated', checkUser);
    window.addEventListener('codeguru_refresh_all', fetchSettings);
    window.addEventListener('focus', fetchSettings);

    return () => {
      window.removeEventListener('storage', checkUser);
      window.removeEventListener('codeguru_user_updated', checkUser);
      window.removeEventListener('codeguru_refresh_all', fetchSettings);
      window.removeEventListener('focus', fetchSettings);
    };
  }, []);

  const handleBrandClick = () => {
    if (setActiveTab) setActiveTab('home');
    if (router) router.push('/');
  };

  const handleProfileClick = () => {
    if (setActiveTab) setActiveTab('profile');
    if (router) router.push('/profile');
  };

  return (
    <header className="fixed top-0 left-0 right-0 w-full bg-white/85 backdrop-blur-2xl backdrop-saturate-150 border-b border-slate-900/[0.06] shadow-[0_1px_0_rgba(255,255,255,0.9)_inset,0_10px_30px_-18px_rgba(15,23,42,0.25)] z-50 pt-[env(safe-area-inset-top)]">
      <div className="w-full h-[3px]" style={{ background: 'linear-gradient(90deg, #ea580c 0%, #fb923c 50%, #ea580c 100%)' }} />
      <div className="w-full max-w-7xl mx-auto px-2.5 sm:px-4 lg:px-8">
        <div className="flex justify-between items-center h-[60px] sm:h-[76px] py-1 sm:py-0 w-full gap-1 sm:gap-4">
          
          {/* LEFT SIDE: LOGO ICON, LOGO TEXT, AND LOCATION */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-shrink-0">
            {/* Logo Icon */}
            <button
              suppressHydrationWarning
              onClick={handleBrandClick}
              className="w-9 h-9 min-w-[36px] sm:w-11 sm:h-11 flex-shrink-0 flex items-center justify-center rounded-xl cg-icon-3d p-1 cursor-pointer hover:-translate-y-0.5 active:translate-y-0.5 transition-transform"
              title="CodeGurru Home"
            >
              <img
                src="/logo.png"
                alt="CODE GURRU"
                className="w-full h-full object-contain-xs"
                onError={(e) => {
                  e.target.src = '/logo-icon.png';
                }}
              />
            </button>

            {/* Brand Title & Subtitle: 3D Embossed CODE GURRU Logo */}
            <div className="flex flex-col justify-center min-w-0 flex-shrink">
              <div
                onClick={handleBrandClick}
                className="flex items-center cursor-pointer min-w-0 group"
                title="CodeGurru Home"
              >
                <img
                  src="/brand-text-logo.png"
                  alt="CODE GURRU"
                  className="h-4 min-[360px]:h-[18px] sm:h-6 md:h-7 w-auto max-w-[120px] min-[360px]:max-w-[140px] sm:max-w-[180px] md:max-w-[210px] object-contain shrink-0 select-none-2xs group-hover:scale-105 active:scale-95 transition-transform"
                />
              </div>

              {/* Location Tag */}
              {selectedLocation && (
                <div className="flex items-center min-w-0 mt-0.5">
                  <button
                    suppressHydrationWarning
                    onClick={onOpenLocationModal}
                    className="inline-flex items-center gap-0.5 text-[11px] text-slate-500 hover:text-orange-600 font-semibold transition-colors cursor-pointer"
                    title="Change Location"
                  >
                    <MapPin className="text-orange-500 flex-shrink-0 w-3 h-3" />
                    <span className="truncate">{selectedLocation.name}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* MIDDLE DESKTOP NAVIGATION LINKS */}
          <nav className="hidden md:flex items-center gap-1 lg:gap-2 mx-2 lg:mx-4 flex-shrink-0">
            <Link
              href="/"
              onClick={() => setActiveTab && setActiveTab('home')}
              className={`px-3 py-2 rounded-xl font-bold text-xs lg:text-sm transition-colors ${
                pathname === '/' ? 'cg-pill-on' : 'text-slate-600 hover:text-orange-600 hover:bg-slate-900/[0.04]'
              }`}
            >
              Home
            </Link>
            <Link
              href="/courses"
              onClick={() => setActiveTab && setActiveTab('courses')}
              className={`px-3 py-2 rounded-xl font-bold text-xs lg:text-sm transition-colors ${
                pathname === '/courses' ? 'cg-pill-on' : 'text-slate-600 hover:text-orange-600 hover:bg-slate-900/[0.04]'
              }`}
            >
              Courses
            </Link>
            <Link
              href="/services"
              onClick={() => setActiveTab && setActiveTab('services')}
              className={`px-3 py-2 rounded-xl font-bold text-xs lg:text-sm transition-colors ${
                pathname === '/services' ? 'cg-pill-on' : 'text-slate-600 hover:text-orange-600 hover:bg-slate-900/[0.04]'
              }`}
            >
              Services
            </Link>
            <Link
              href="/placements"
              onClick={() => setActiveTab && setActiveTab('placements')}
              className={`px-3 py-2 rounded-xl font-bold text-xs lg:text-sm transition-colors ${
                pathname === '/placements' ? 'cg-pill-on' : 'text-slate-600 hover:text-orange-600 hover:bg-slate-900/[0.04]'
              }`}
            >
              Placements
            </Link>
            <Link
              href="/about"
              onClick={() => setActiveTab && setActiveTab('about')}
              className={`px-3 py-2 rounded-xl font-bold text-xs lg:text-sm transition-colors ${
                pathname === '/about' ? 'cg-pill-on' : 'text-slate-600 hover:text-orange-600 hover:bg-slate-900/[0.04]'
              }`}
            >
              About
            </Link>
            <Link
              href="/contact"
              onClick={() => setActiveTab && setActiveTab('contact')}
              className={`px-3 py-2 rounded-xl font-bold text-xs lg:text-sm transition-colors ${
                pathname === '/contact' ? 'cg-pill-on' : 'text-slate-600 hover:text-orange-600 hover:bg-slate-900/[0.04]'
              }`}
            >
              Contact
            </Link>
            {user && showMyBatch && (
              <Link
                href="/my-batch"
                onClick={() => setActiveTab && setActiveTab('my-batch')}
                className={`px-3 py-2 rounded-xl font-bold text-xs lg:text-sm transition-colors flex items-center gap-1.5 ${
                  pathname === '/my-batch' ? 'cg-pill-on' : 'text-slate-600 hover:text-orange-600 hover:bg-slate-900/[0.04]'
                }`}
              >
                <School className="w-4 h-4" />
                <span>My Batch</span>
              </Link>
            )}
          </nav>

          {/* RIGHT SIDE: USER PROFILE / LOGIN / REGISTER BUTTONS */}
          <div className="flex items-center gap-1 min-[360px]:gap-1.5 sm:gap-3 md:gap-4 flex-shrink-0 ml-auto">
            {user && (
              // Logged in: My Batch (batch, attendance, progress)
              <Link
                href="/my-batch"
                onClick={() => setActiveTab && setActiveTab('my-batch')}
                className={`h-9 sm:h-10 px-3 sm:px-4 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-1.5 border transition-all active:scale-95 shrink-0 ${
                  pathname === '/my-batch'
                    ? 'cg-pill-on border-transparent'
                    : 'cg-btn-white'
                }`}
                title="My Batch"
              >
                <School className="w-4 h-4 text-orange-500 shrink-0" />
                <span>My Batch</span>
              </Link>
            )}
            {user ? (
              // Logged in: the initial badge opens the profile (logout lives there)
              <button
                suppressHydrationWarning
                onClick={handleProfileClick}
                className="w-9 h-9 sm:w-10 sm:h-10 aspect-square rounded-xl cg-btn-3d font-bold flex items-center justify-center text-base sm:text-lg uppercase ring-2 ring-white transition-all cursor-pointer active:scale-95 shrink-0 overflow-hidden"
                title={user.name ? `${user.name} · View Profile` : 'View Profile'}
                aria-label="View Profile"
              >
                {photoUrl ? <img src={photoUrl} alt={user.name || 'Profile'} className="w-full h-full object-cover" /> : (user.name?.trim()?.[0] || 'U')}
              </button>
            ) : (
              <div className="inline-flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
                {/* LOGIN BUTTON */}
                <button
                  suppressHydrationWarning
                  onClick={onOpenLogin || onOpenContactModal}
                  className="cg-btn-white rounded-xl h-9 sm:h-10 flex items-center justify-center gap-1.5 px-3 sm:px-4 font-semibold text-xs sm:text-sm cursor-pointer group"
                  title="Student Login"
                >
                  <LogIn className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.3] group-hover:translate-x-0.5 transition-transform duration-200 shrink-0" />
                  <span className="font-semibold tracking-tight">Login</span>
                </button>

                {/* REGISTER BUTTON */}
                <button
                  suppressHydrationWarning
                  onClick={onOpenRegister || onOpenInquiryModal}
                  className="cg-btn-3d rounded-xl h-9 sm:h-10 flex items-center justify-center gap-1.5 px-3.5 sm:px-5 font-semibold text-xs sm:text-sm cursor-pointer group relative overflow-hidden"
                  title="New Registration"
                >
                  {/* Subtle Light Shimmer Sweep Animation */}
                  <span className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent -skew-x-12 pointer-events-none animate-btn-shimmer" />

                  <UserPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white stroke-[2.3] group-hover:scale-110 group-hover:rotate-6 transition-transform duration-200 shrink-0 relative z-10" />
                  <span className="font-semibold text-white tracking-tight relative z-10">Register</span>
                </button>
              </div>
            )}
          </div>

        </div>
      </div>
    </header>
  );
}
