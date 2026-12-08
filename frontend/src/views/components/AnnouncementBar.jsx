'use client';

/**
 * Thin bar under the fixed header, set from admin → Website Settings.
 * The visitor can close it; it comes back when the text changes.
 */
import React, { useEffect, useState } from 'react';
import { Megaphone, X } from 'lucide-react';

const KEY = 'cg_announcement_closed';

export default function AnnouncementBar({ announcement }) {
  const [closed, setClosed] = useState(true); // hidden until we know, so it never flashes

  useEffect(() => {
    if (!announcement) return;
    try { setClosed(localStorage.getItem(KEY) === announcement.text); } catch { setClosed(false); }
  }, [announcement]);

  if (!announcement || closed) return null;

  const { text, link } = announcement;
  const external = /^https?:\/\//i.test(link);
  const close = () => {
    setClosed(true);
    try { localStorage.setItem(KEY, text); } catch { /* private mode */ }
  };

  const body = (
    <>
      <Megaphone className="w-4 h-4 shrink-0 hidden sm:block" />
      <span className="line-clamp-2 sm:line-clamp-1">{text}</span>
      {link && <span className="underline underline-offset-2 shrink-0 whitespace-nowrap">{external ? 'Open →' : 'Know more →'}</span>}
    </>
  );

  return (
    <div className="relative z-40 bg-gradient-to-r from-amber-500 to-orange-500 text-white text-[12px] sm:text-[13px] font-bold">
      <div className="max-w-7xl mx-auto pl-4 pr-10 py-2 flex items-center justify-center gap-2 text-center">
        {link ? (
          <a href={link} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="flex items-center justify-center gap-2 hover:opacity-90">
            {body}
          </a>
        ) : body}
      </div>
      <button onClick={close} aria-label="Close announcement" className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full hover:bg-white/20 cursor-pointer">
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
