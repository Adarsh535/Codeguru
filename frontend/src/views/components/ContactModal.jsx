'use client';

import { PhoneCall as PhoneInTalkIcon, Phone as PhoneIcon, Mail as EmailIcon, Twitter as TwitterIcon, Instagram as InstagramIcon, Linkedin as LinkedInIcon, Facebook as FacebookIcon, X as CloseIcon, ChevronRight as ChevronRightIcon } from 'lucide-react';
import { WhatsAppIcon as WhatsAppIcon, TelegramIcon as TelegramIcon } from './BrandIcons';
import React, { useEffect, useState } from 'react';

export default function ContactModal({ isOpen, onClose }) {
  const [renderModal, setRenderModal] = useState(false);
  const [isClosing, setIsClosing] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setRenderModal(true);
      setIsClosing(false);
    } else if (renderModal) {
      setIsClosing(true);
      const timer = setTimeout(() => {
        setRenderModal(false);
        setIsClosing(false);
      }, 260);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && renderModal && !isClosing) {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [renderModal, isClosing]);

  if (!renderModal) return null;

  const handleClose = () => {
    setIsClosing(true);
    setTimeout(() => {
      onClose();
    }, 260);
  };

  const contactOptions = [
    {
      id: 'call',
      name: 'Direct Call (Line 1)',
      subtitle: '+91 72388 29360',
      icon: PhoneIcon,
      bgColor: 'bg-emerald-500',
      actionText: 'CALL NOW',
      actionStyle: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-600 hover:text-white',
      link: 'tel:+917238829360'
    },
    {
      id: 'call2',
      name: 'Direct Call (Line 2)',
      subtitle: '+91 72388 29132',
      icon: PhoneIcon,
      bgColor: 'bg-teal-500',
      actionText: 'CALL NOW',
      actionStyle: 'bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-600 hover:text-white',
      link: 'tel:+917238829132'
    },
    {
      id: 'whatsapp',
      name: 'WhatsApp Support',
      subtitle: '+91 72388 29360',
      icon: WhatsAppIcon,
      bgColor: 'bg-emerald-600',
      actionText: 'CHAT NOW',
      actionStyle: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-600 hover:text-white',
      link: 'https://wa.me/917238829360'
    },
    {
      id: 'email',
      name: 'Email Desk',
      subtitle: 'info@codegurru.in',
      icon: EmailIcon,
      bgColor: 'bg-rose-500',
      actionText: 'SEND MAIL',
      actionStyle: 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-600 hover:text-white',
      link: 'mailto:info@codegurru.in'
    },
    {
      id: 'telegram',
      name: 'Telegram Channel',
      subtitle: 'Latest Drive Updates',
      icon: TelegramIcon,
      bgColor: 'bg-sky-500',
      actionText: 'JOIN GROUP',
      actionStyle: 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-500 hover:text-white',
      link: 'https://t.me'
    },
    {
      id: 'instagram',
      name: 'Instagram',
      subtitle: '@codegurru_official',
      icon: InstagramIcon,
      bgColor: 'bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600',
      actionText: 'FOLLOW US',
      actionStyle: 'bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-600 hover:text-white',
      link: 'https://instagram.com/codegurru_official'
    },
    {
      id: 'linkedin',
      name: 'LinkedIn',
      subtitle: 'CodeGurru Network',
      icon: LinkedInIcon,
      bgColor: 'bg-blue-600',
      actionText: 'CONNECT',
      actionStyle: 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-600 hover:text-white',
      link: 'https://linkedin.com/company/codegurru'
    },
    {
      id: 'twitter',
      name: 'Twitter (X)',
      subtitle: '@codegurru_in',
      icon: TwitterIcon,
      bgColor: 'bg-slate-900',
      actionText: 'FOLLOW',
      actionStyle: 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-900 hover:text-white',
      link: 'https://twitter.com/codegurru_in'
    },
    {
      id: 'facebook',
      name: 'Facebook Page',
      subtitle: 'Placement Updates',
      icon: FacebookIcon,
      bgColor: 'bg-indigo-600',
      actionText: 'LIKE PAGE',
      actionStyle: 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-600 hover:text-white',
      link: 'https://facebook.com'
    }
  ];

  return (
    <div
      onClick={handleClose}
      className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-4 pb-[max(18px,env(safe-area-inset-bottom,18px))] bg-slate-950/60 backdrop-blur-sm select-none transition-all duration-300 ${
        isClosing ? 'animate-backdrop-out' : 'animate-backdrop-in'
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-full sm:max-w-md min-w-[280px] max-h-[92vh] sm:max-h-[88vh] bg-gradient-to-b from-slate-900 to-slate-950 rounded-3xl overflow-hidden border border-white/10 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.7)] flex flex-col transition-all duration-300 transform ${
          isClosing ? 'animate-modal-slide-down' : 'animate-modal-slide-up'
        }`}
      >
        {/* ambient glow */}
        <div className="pointer-events-none absolute -top-16 left-1/2 -translate-x-1/2 w-64 h-64 bg-orange-500/20 blur-3xl rounded-full" />

        {/* Sticky Header Container (Handle + Title + Close) */}
        <div className="relative sticky top-0 z-20 bg-white/[0.04] backdrop-blur-2xl px-4 pt-2.5 pb-3 border-b border-white/10 shrink-0">
          {/* Top Pull Handle Indicator */}
          <div className="pb-2 flex justify-center cursor-pointer" onClick={handleClose}>
            <div className="w-12 h-1.5 bg-white/15 hover:bg-white/25 rounded-full transition-colors" />
          </div>

          {/* Header Row */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-gradient-to-b from-orange-400 to-orange-600 flex items-center justify-center shrink-0 shadow-[0_10px_24px_-6px_rgba(249,115,22,0.55)]">
                <PhoneInTalkIcon className="!w-5 !h-5 text-white" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-semibold text-white font-heading tracking-tight flex items-center gap-2">
                  Connect with CodeGurru
                  <span className="px-2 py-0.5 text-xs font-bold bg-orange-500/15 text-orange-300 rounded-full border border-orange-500/30">
                    24/7
                  </span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 font-medium">Select a channel to get instant response</p>
              </div>
            </div>

            {/* Close Button */}
            <button
              suppressHydrationWarning
              onClick={handleClose}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/70 hover:text-white transition-colors shrink-0 active:scale-90 cursor-pointer"
              title="Close modal"
            >
              <CloseIcon className="!w-4 !h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Single-Column Options List */}
        <div className="relative p-3 sm:p-4 flex flex-col gap-2 flex-1 overflow-y-auto no-scrollbar">
          {contactOptions.map((item, index) => {
            const IconComponent = item.icon;
            return (
              <a
                key={item.id}
                href={item.link}
                target={item.link.startsWith('tel:') ? undefined : '_blank'}
                rel={item.link.startsWith('tel:') ? undefined : 'noopener noreferrer'}
                onClick={handleClose}
                style={{ animationDelay: `${index * 30}ms` }}
                className="p-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.07] border border-white/10 hover:border-orange-400/40 flex items-center justify-between transition-all duration-200 group text-left active:scale-[0.98]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-10 h-10 rounded-full ${item.bgColor} text-white shrink-0 flex items-center justify-center shadow-sm transition-transform duration-200 group-hover:scale-105`}>
                    <IconComponent className="!w-5 !h-5" />
                  </div>
                  <div className="min-w-0 truncate">
                    <div className="text-xs sm:text-sm font-semibold text-white truncate group-hover:text-orange-300 transition-colors">
                      {item.name}
                    </div>
                    <span className="text-xs sm:text-xs text-slate-400 truncate block font-medium mt-0.5">{item.subtitle}</span>
                  </div>
                </div>

                <span className="px-3 py-1 text-xs sm:text-xs font-bold rounded-full border border-white/10 bg-white/5 text-slate-200 group-hover:bg-orange-500/15 group-hover:text-orange-300 group-hover:border-orange-500/30 transition-all duration-200 shrink-0 ml-2 flex items-center gap-0.5">
                  {item.actionText}
                  <ChevronRightIcon className="!w-3 !h-3 group-hover:translate-x-0.5 transition-transform" />
                </span>
              </a>
            );
          })}
        </div>

        {/* Footer Hint */}
        <div className="relative px-4 py-2.5 bg-white/[0.03] border-t border-white/10 flex items-center justify-between text-xs text-slate-400 shrink-0">
          <span className="flex items-center gap-1.5 font-bold text-emerald-400">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            <span>Agents Available Online</span>
          </span>
          <span className="text-slate-500 font-medium">Tap anywhere to close</span>
        </div>
      </div>
    </div>
  );
}
