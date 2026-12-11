'use client';

/**
 * Public student ID card check (opened by the QR on the card).
 * Needs the key from the QR (?k=...), so nobody can list students by guessing IDs.
 * Shows only what the API returns: name, student ID, course, batch, branch, validity.
 */
import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { BadgeCheck, Ban, SearchX, Loader2 } from 'lucide-react';
import { apiFetch } from '../../../models/apiClient';

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');

function Detail({ label, value }) {
  return (
    <div>
      <dt className="text-[13px] text-[#4B5070]">{label}</dt>
      <dd className="m-0 font-semibold text-[#14162B] break-words">{value || '—'}</dd>
    </div>
  );
}

export default function VerifyIdClient({ studentId }) {
  const params = useSearchParams();
  const key = String(params.get('k') || '').slice(0, 40);
  const [state, setState] = useState({ status: 'loading' });

  useEffect(() => {
    let alive = true;
    if (!studentId || !key) { setState({ status: 'notfound' }); return undefined; }
    apiFetch(`/portal/verify-id/${encodeURIComponent(studentId)}?k=${encodeURIComponent(key)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!alive) return;
        if (res.status === 404) setState({ status: 'notfound' });
        else if (!res.ok || data.success === false) setState({ status: 'error', message: data.message || 'Could not check this ID card. Please try again.' });
        else setState({ status: 'found', data: data.data });
      })
      .catch(() => alive && setState({ status: 'error', message: 'Could not reach the server. Please check your internet and try again.' }));
    return () => { alive = false; };
  }, [studentId, key]);

  const d = state.data;
  return (
    <div className="min-h-screen bg-[#F4F5FA] px-4 py-10 sm:py-16">
      <div className="max-w-xl mx-auto flex flex-col gap-5">
        <header>
          <h1 className="m-0 text-[28px] font-bold font-heading text-[#14162B]">Student ID card check</h1>
          <p className="m-0 mt-1 text-[15px] text-[#4B5070]">This page opens from the QR code on a Code Guru student ID card.</p>
        </header>

        {state.status === 'loading' && (
          <section className="bg-white rounded-[22px] p-6 shadow-[0_18px_40px_-20px_rgba(15,23,42,0.25)] flex items-center gap-3 text-[#4B5070]" aria-live="polite">
            <Loader2 className="w-5 h-5 animate-spin" /> Checking ID card…
          </section>
        )}

        {state.status === 'notfound' && (
          <section className="bg-white rounded-[22px] p-6 shadow-[0_18px_40px_-20px_rgba(15,23,42,0.25)] border-2 border-[#FCA5A5] flex items-start gap-3" aria-live="polite">
            <div className="w-10 h-10 shrink-0 rounded-full bg-[#B91C1C] text-white flex items-center justify-center"><SearchX className="w-5 h-5" /></div>
            <div>
              <div className="font-bold text-[20px] text-[#7F1D1D]">ID card not verified</div>
              <p className="m-0 text-[15px] text-[#4B5070]">This QR code does not match a Code Guru student ID card. Scan the QR on the card again, or call the institute.</p>
            </div>
          </section>
        )}

        {state.status === 'error' && (
          <section className="bg-white rounded-[22px] p-6 shadow-[0_18px_40px_-20px_rgba(15,23,42,0.25)] border-2 border-[#FCD34D] text-[15px] text-[#92400E]" aria-live="polite">{state.message}</section>
        )}

        {state.status === 'found' && d && (
          <section className={`bg-white rounded-[22px] p-6 shadow-[0_18px_40px_-20px_rgba(15,23,42,0.25)] flex flex-col gap-4 border-2 ${d.valid ? 'border-[#86EFAC]' : 'border-[#FCA5A5]'}`} aria-live="polite">
            <div className="flex items-center gap-2.5">
              <div className={`w-10 h-10 rounded-full text-white flex items-center justify-center ${d.valid ? 'bg-[#15803D]' : 'bg-[#B91C1C]'}`}>
                {d.valid ? <BadgeCheck className="w-6 h-6" /> : <Ban className="w-5 h-5" />}
              </div>
              <div>
                <div className={`font-bold text-[20px] ${d.valid ? 'text-[#14532D]' : 'text-[#7F1D1D]'}`}>{d.valid ? 'Genuine and valid' : 'Not valid now'}</div>
                <div className="text-[14px] text-[#4B5070]">{d.valid ? 'This is a current Code Guru student.' : (d.reason || 'This card is no longer valid.')}</div>
              </div>
            </div>
            <dl className="m-0 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
              <Detail label="Name" value={d.name} />
              <Detail label={d.kind === 'staff' ? 'Staff ID' : 'Student ID'} value={d.studentId} />
              <Detail label={d.kind === 'staff' ? 'Designation' : 'Course'} value={d.courseName} />
              {d.kind !== 'staff' && <Detail label="Batch" value={d.batchCode} />}
              <Detail label="Branch" value={d.branch ? [d.branch.title, d.branch.city].filter(Boolean).join(', ') : ''} />
              <Detail label="Valid till" value={fmtDate(d.validTill)} />
            </dl>
          </section>
        )}
      </div>
    </div>
  );
}
