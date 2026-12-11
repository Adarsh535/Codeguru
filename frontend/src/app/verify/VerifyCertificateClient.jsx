'use client';

/**
 * Public certificate verification (design: CertVerify.html).
 * Enter a certificate number, or open /verify?no=CG-AYD-2026-0001
 * (or /verify/CG-AYD-2026-0001, the link printed on the certificate).
 * Shows only what the public API returns: name, course, batch, branch,
 * issue date, grade and status.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { BadgeCheck, Ban, SearchX, Search, Loader2, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../../models/apiClient';
import { BUSINESS_CONFIG } from '../../config/business';

const CERT_NO_RE = /^[A-Z0-9-]{4,40}$/;
const clean = (v) => String(v || '').toUpperCase().replace(/\s+/g, '').slice(0, 40);
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');

function Detail({ label, value }) {
  return (
    <div>
      <dt className="text-[13px] text-[#4B5070]">{label}</dt>
      <dd className="m-0 font-semibold text-[#14162B] break-words">{value || '—'}</dd>
    </div>
  );
}

function ResultCard({ state }) {
  if (state.status === 'loading') {
    return (
      <section className="bg-white rounded-[18px] p-6 flex items-center gap-3 text-[#4B5070]" aria-live="polite">
        <Loader2 className="w-5 h-5 animate-spin" /> Checking certificate…
      </section>
    );
  }
  if (state.status === 'notfound') {
    return (
      <section className="bg-white rounded-[18px] p-6 border-2 border-[#FCA5A5] flex items-start gap-3" aria-live="polite">
        <div className="w-10 h-10 shrink-0 rounded-full bg-[#B91C1C] text-white flex items-center justify-center"><SearchX className="w-5 h-5" /></div>
        <div>
          <div className="font-bold text-[20px] text-[#7F1D1D]">Certificate not found</div>
          <p className="m-0 text-[15px] text-[#4B5070]">
            No Code Guru certificate has the number <b className="text-[#14162B]">{state.certNo}</b>. Check the number printed on the certificate and try again.
          </p>
        </div>
      </section>
    );
  }
  if (state.status === 'error') {
    return (
      <section className="bg-white rounded-[18px] p-6 border-2 border-[#FCD34D] text-[15px] text-[#92400E]" aria-live="polite">
        {state.message}
      </section>
    );
  }
  if (state.status !== 'found') return null;

  const c = state.data;
  const valid = c.status === 'issued';
  const branch = c.branch ? [c.branch.title, c.branch.city].filter(Boolean).join(', ') : '';
  return (
    <section
      className={`bg-white rounded-[18px] p-6 flex flex-wrap gap-6 border-2 ${valid ? 'border-[#86EFAC]' : 'border-[#FCA5A5]'}`}
      aria-live="polite"
    >
      <div className="flex-[999_1_360px] flex flex-col gap-4">
        <div className="flex items-center gap-2.5">
          <div className={`w-10 h-10 rounded-full text-white flex items-center justify-center ${valid ? 'bg-[#15803D]' : 'bg-[#B91C1C]'}`}>
            {valid ? <BadgeCheck className="w-6 h-6" /> : <Ban className="w-5 h-5" />}
          </div>
          <div>
            <div className={`font-bold text-[20px] ${valid ? 'text-[#14532D]' : 'text-[#7F1D1D]'}`}>
              {valid ? 'Genuine certificate' : 'Certificate revoked'}
            </div>
            <div className="text-[14px] text-[#4B5070]">
              {valid ? 'Issued by Code Guru and currently valid.' : 'This certificate was issued by Code Guru but has been cancelled and is no longer valid.'}
            </div>
          </div>
        </div>
        <dl className="m-0 grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3.5 text-[16px]">
          <Detail label="Name" value={c.studentName} />
          <Detail label="Course" value={c.courseName} />
          <Detail label="Batch" value={c.batchCode} />
          <Detail label="Branch" value={branch} />
          <Detail label="Issue date" value={fmtDate(c.issueDate)} />
          <Detail label="Grade" value={c.grade} />
        </dl>
      </div>
      <div className="flex-[1_1_180px] flex flex-col items-center justify-center gap-2 text-center">
        <div className={`w-[120px] h-[120px] rounded-xl flex items-center justify-center ${valid ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEE2E2] text-[#B91C1C]'}`}>
          {valid ? <ShieldCheck className="w-14 h-14" /> : <Ban className="w-14 h-14" />}
        </div>
        <span className="text-[13px] text-[#4B5070]">Certificate No.</span>
        <span className="text-[15px] font-bold text-[#14162B] break-all">{c.certNo}</span>
      </div>
    </section>
  );
}

export default function VerifyCertificateClient({ initialNo = '' }) {
  const searchParams = useSearchParams();
  const fromUrl = clean(initialNo || searchParams?.get('no') || '');
  const [input, setInput] = useState(fromUrl);
  const [state, setState] = useState({ status: 'idle' });
  const lastRun = useRef('');

  const verify = useCallback(async (raw) => {
    const certNo = clean(raw);
    if (!certNo) { setState({ status: 'error', message: 'Please enter the certificate number.' }); return; }
    if (!CERT_NO_RE.test(certNo)) { setState({ status: 'notfound', certNo }); return; }
    setState({ status: 'loading' });
    try {
      const res = await apiFetch(`/certificates/verify/${encodeURIComponent(certNo)}`, { method: 'GET' });
      if (res.status === 404) { setState({ status: 'notfound', certNo }); return; }
      if (res.status === 429) { setState({ status: 'error', message: 'Too many checks from your network. Please wait a minute and try again.' }); return; }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.message || 'Could not check right now.');
      setState({ status: 'found', data: data.data });
    } catch (e) {
      setState({ status: 'error', message: e.message || 'Could not check right now. Please try again.' });
    }
  }, []);

  // Deep link: /verify?no=… or /verify/<certNo>
  useEffect(() => {
    if (fromUrl && lastRun.current !== fromUrl) {
      lastRun.current = fromUrl;
      setInput(fromUrl);
      verify(fromUrl);
    }
  }, [fromUrl, verify]);

  const onSubmit = (e) => {
    e.preventDefault();
    const certNo = clean(input);
    setInput(certNo);
    if (typeof window !== 'undefined' && certNo) {
      window.history.replaceState(null, '', `/verify?no=${encodeURIComponent(certNo)}`);
    }
    lastRun.current = certNo;
    verify(certNo);
  };

  const phone = BUSINESS_CONFIG?.contact?.primaryPhone || '';
  const email = BUSINESS_CONFIG?.contact?.email || '';

  return (
    <div className="min-h-screen bg-[#F4F5FA] text-[#14162B]">
      <main className="w-full max-w-[880px] mx-auto px-5 py-12 flex flex-col gap-6">
        <div className="text-center flex flex-col gap-2">
          <h1 className="m-0 text-[28px] sm:text-[34px] font-bold">Verify a Code Guru Certificate</h1>
          <p className="m-0 text-[17px] text-[#4B5070]">Enter the certificate number printed on the certificate.</p>
        </div>

        <form onSubmit={onSubmit} className="bg-white rounded-[22px] p-5 flex flex-wrap gap-3 items-end shadow-[0_18px_40px_-20px_rgba(15,23,42,0.25)]">
          <div className="flex-[1_1_300px] flex flex-col gap-1.5">
            <label htmlFor="certNo" className="text-[14px] font-semibold">Certificate number</label>
            <input
              id="certNo"
              type="text"
              inputMode="text"
              autoComplete="off"
              spellCheck={false}
              placeholder="CG-AYD-2026-0001"
              value={input}
              maxLength={40}
              onChange={(e) => setInput(e.target.value)}
              className="h-[50px] border-[1.5px] border-[#D5D8E4] rounded-xl px-4 text-[17px] uppercase focus:outline-none focus:border-orange-500"
            />
          </div>
          <button
            type="submit"
            disabled={state.status === 'loading'}
            className="h-[50px] rounded-xl bg-gradient-to-b from-orange-400 to-orange-600 hover:from-orange-400 hover:to-orange-500 text-white px-7 text-[17px] font-semibold flex items-center gap-2 shadow-[0_8px_18px_-6px_rgba(249,115,22,0.55)] disabled:opacity-60"
          >
            <Search className="w-5 h-5" /> Verify
          </button>
        </form>

        <ResultCard state={state} />

        <p className="m-0 text-[14px] text-[#4B5070] text-center">
          Something looks wrong? Contact Code Guru{phone ? ` at ${phone}` : ''}{email ? ` · ${email}` : ''}.
        </p>
      </main>
    </div>
  );
}
