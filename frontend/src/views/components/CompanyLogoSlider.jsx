'use client';

import React from 'react';

// Fallback logo: brand initial on an orange 3D dot (used when a CDN logo is missing)
const letterLogo = (name = '') =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fb923c"/><stop offset="1" stop-color="#ea580c"/></linearGradient></defs><circle cx="16" cy="16" r="15" fill="url(#g)"/><text x="16" y="21.5" text-anchor="middle" font-family="Arial,sans-serif" font-size="15" font-weight="700" fill="#fff">${(name[0] || '?').toUpperCase()}</text></svg>`
  )}`;

export default function CompanyLogoSlider({ onOpenContactModal }) {
  const companies = [
    {
      id: 'razorpay',
      name: 'Razorpay',
      borderBg: 'border border-sky-200 text-sky-900',
      logo: 'https://cdn.simpleicons.org/razorpay/0C2340'
    },
    {
      id: 'tcs',
      name: 'TCS Digital',
      borderBg: 'border border-purple-200 text-slate-800',
      logo: 'https://cdn.simpleicons.org/tata/00529C'
    },
    {
      id: 'infosys',
      name: 'Infosys PowerCoder',
      borderBg: 'border border-blue-200 text-blue-800',
      logo: 'https://cdn.simpleicons.org/infosys/007CC3'
    },
    {
      id: 'accenture',
      name: 'Accenture',
      borderBg: 'border border-slate-300 text-slate-800',
      logo: 'https://cdn.simpleicons.org/accenture/A100FF'
    },
    {
      id: 'microsoft',
      name: 'Microsoft',
      borderBg: 'border border-blue-200 text-slate-800',
      logo: 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons/windows11/windows11-original.svg'
    },
    {
      id: 'google',
      name: 'Google',
      borderBg: 'border border-green-200 text-slate-800',
      logo: 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons/google/google-original.svg'
    },
    {
      id: 'amazon',
      name: 'Amazon',
      borderBg: 'border border-yellow-200 text-slate-800',
      logo: ''
    }
  ];

  const doubleCompanies = [...companies, ...companies, ...companies];

  return (
    <div className="w-full flex flex-col gap-2 pt-1 pb-3 sm:pb-4 overflow-hidden relative z-10 select-none">
      <div className="w-full inline-flex flex-nowrap overflow-hidden [mask-image:_linear-gradient(to_right,transparent_0,_black_24px,_black_calc(100%-24px),transparent_100%)]">
        <ul className="flex items-center justify-start [&_li]:mx-1.5 animate-[marquee_30s_linear_infinite] md:animate-[marquee_36s_linear_infinite] w-max hover:[animation-play-state:paused]">
          {doubleCompanies.map((comp, index) => (
            <li
              key={`${comp.id}-${index}`}
              onClick={onOpenContactModal}
              className="cg-btn-white flex flex-shrink-0 items-center justify-start gap-1.5 sm:gap-2 pl-1.5 pr-3 py-1 sm:py-1.5 rounded-full cursor-pointer text-slate-700 mb-1"
            >
              <img
                src={comp.logo || letterLogo(comp.name)}
                alt={comp.name}
                onError={(e) => { e.target.onerror = null; e.target.src = letterLogo(comp.name); }}
                className="w-6 h-6 sm:w-7 sm:h-7 p-1 rounded-full cg-icon-3d object-contain"
              />
              <span className="font-semibold text-xs sm:text-xs whitespace-nowrap tracking-tight">
                {comp.name}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

