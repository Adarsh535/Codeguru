'use client';

/**
 * ============================================================================
 * PAGE: STUDENT CHAT WITH THE CODE GURU TEAM (StudentChatPage.jsx)
 * ============================================================================
 * Route: /chat. Dark header (brand chrome), white staff bubbles on the left,
 * light-orange student bubbles on the right, rounded composer. The website
 * has no live connection, so the page asks
 * for new messages every 10 s while the tab is visible.
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, Send, MessageCircle, LogIn, ImagePlus, X } from 'lucide-react';
import { useModals } from '../../context/ModalsContext';
import { apiFetch } from '../../models/apiClient';
import { getCachedStudent, refreshStudent } from '../../utils/studentSession';
import { shrinkPhoto } from '../../utils/shrinkPhoto';

/** A private chat photo: loaded with the login token, opens full size on tap */
function ChatPhoto({ id }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    let made = '';
    apiFetch(`/chat/me/photos/${id}`)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error('gone'))))
      .then((b) => { made = URL.createObjectURL(b); if (alive) setUrl(made); })
      .catch(() => alive && setFailed(true));
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [id]);
  if (failed) return <div className="text-xs italic" style={{ color: '#4B5070' }}>Photo no longer available</div>;
  if (!url) return <div className="w-48 h-32 rounded-xl animate-pulse" style={{ background: '#DDE1EC' }} />;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="block">
      <img src={url} alt="Photo in chat" className="max-w-full max-h-72 rounded-xl" />
    </a>
  );
}

const POLL_MS = 10000;
const MAX_LEN = 2000;

const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
const fmtTime = (d) => new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
const fmtDayLabel = (d) => {
  const now = new Date();
  if (sameDay(d, now)) return 'Today';
  if (sameDay(d, new Date(now.getTime() - 864e5))) return 'Yesterday';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const mergeMessages = (prev, next) => {
  const map = new Map(prev.map((m) => [String(m._id), m]));
  next.forEach((m) => map.set(String(m._id), m));
  return [...map.values()].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
};

export default function StudentChatPage() {
  const modals = useModals();
  const [student, setStudent] = useState(undefined); // undefined = checking, null = logged out
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState('');
  const fileRef = useRef(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const scroller = useRef(null);
  const stickBottom = useRef(true);
  const lastAt = useRef(null);
  const busy = useRef(false);

  // Who is logged in (cache first, then the server)
  useEffect(() => {
    let alive = true;
    setStudent(getCachedStudent());
    refreshStudent()
      .catch(() => getCachedStudent())
      .then((s) => { if (alive) setStudent(s || null); });
    const onUserChange = () => { if (alive) setStudent(getCachedStudent()); };
    window.addEventListener('codeguru_user_updated', onUserChange);
    return () => {
      alive = false;
      window.removeEventListener('codeguru_user_updated', onUserChange);
    };
  }, []);

  const studentKey = student?.studentId || '';

  const fetchMessages = useCallback(async (initial = false) => {
    if (busy.current && !initial) return;
    busy.current = true;
    try {
      const after = !initial && lastAt.current ? `?after=${encodeURIComponent(lastAt.current)}` : '';
      const res = await apiFetch(`/chat/me${after}`);
      if (res.status === 401 || res.status === 403) {
        setStudent(null);
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) throw new Error(data.message || 'Could not load messages.');
      const rows = Array.isArray(data.data) ? data.data : [];
      setMessages((prev) => {
        const merged = initial ? rows : mergeMessages(prev, rows);
        if (merged.length) lastAt.current = merged[merged.length - 1].createdAt;
        return merged;
      });
      setError('');
    } catch (err) {
      setError(err.message || 'Could not load messages.');
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, []);

  // First load + 10 s poll while the page is visible
  useEffect(() => {
    if (!studentKey) return undefined;
    setMessages([]);
    setLoading(true);
    lastAt.current = null;
    stickBottom.current = true;
    fetchMessages(true);
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') fetchMessages(false);
    }, POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') fetchMessages(false); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [studentKey, fetchMessages]);

  // Newest at the bottom; follow new messages unless the student scrolled up
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stickBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const onScroll = () => {
    const el = scroller.current;
    if (el) stickBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const send = async () => {
    const body = text.trim();
    if ((!body && !photo) || sending) return;
    if (body.length > MAX_LEN) {
      setError(`Message is too long (max ${MAX_LEN} characters).`);
      return;
    }
    setSending(true);
    setError('');
    try {
      const res = await apiFetch('/chat/me', { method: 'POST', body: JSON.stringify({ text: body, ...(photo ? { photo } : {}) }) });
      if (res.status === 401 || res.status === 403) {
        setStudent(null);
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) throw new Error(data.message || 'Could not send your message.');
      stickBottom.current = true;
      setMessages((prev) => {
        const merged = mergeMessages(prev, [data.data]);
        lastAt.current = merged[merged.length - 1].createdAt;
        return merged;
      });
      setText('');
      setPhoto('');
    } catch (err) {
      setError(err.message || 'Could not send your message.');
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const goBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) window.history.back();
    else window.location.href = '/my-batch';
  };

  return (
    <div className="w-full max-w-2xl mx-auto px-0 sm:px-4 py-0 sm:py-6">
      <div
        className="flex flex-col overflow-hidden sm:rounded-[26px] sm:shadow-[0_30px_70px_-20px_rgba(15,23,42,0.35)] border-slate-200 sm:border"
        style={{ background: '#EEF0F6', color: '#14162B', height: 'calc(100dvh - 120px)', minHeight: 480 }}
      >
        {/* Header */}
        <header className="flex items-center gap-3 px-4 py-3.5 text-white" style={{ background: 'linear-gradient(180deg, #0f172a, #020617)' }}>
          <button
            type="button"
            onClick={goBack}
            aria-label="Back"
            className="w-11 h-11 rounded-xl flex items-center justify-center cursor-pointer"
            style={{ background: 'rgba(255,255,255,0.12)' }}
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="w-11 h-11 rounded-full flex items-center justify-center font-bold text-sm" style={{ background: 'linear-gradient(180deg, #fb923c, #ea580c)', color: '#ffffff', boxShadow: '0 10px 24px -8px rgba(249,115,22,0.65)' }}>
            CG
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="m-0 text-[17px] font-semibold font-heading truncate">Code Guru team</h1>
            <div className="text-[13px] truncate" style={{ color: '#FDBA74' }}>
              {student ? 'Mentors and counsellors usually reply within a few hours' : 'Ask about your batch, classes, fees or doubts'}
            </div>
          </div>
        </header>

        {student === undefined ? (
          <div className="flex-1 flex items-center justify-center text-sm font-semibold" style={{ color: '#4B5070' }}>Loading…</div>
        ) : !student ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 px-6">
            <div className="w-16 h-16 rounded-full flex items-center justify-center" style={{ background: '#FFEDD5', color: '#C2410C' }}>
              <MessageCircle className="w-8 h-8" />
            </div>
            <h2 className="text-lg font-bold font-heading" style={{ color: '#14162B' }}>Login to chat with your mentor</h2>
            <p className="text-sm max-w-xs" style={{ color: '#4B5070' }}>
              Login with your mobile number (WhatsApp OTP). Your messages go straight to the Code Guru team of your branch.
            </p>
            <button
              type="button"
              onClick={() => modals.openOtpSheet()}
              className="mt-1 inline-flex items-center gap-2 px-5 py-3 rounded-xl text-white font-bold text-sm cursor-pointer"
              style={{ background: 'linear-gradient(180deg, #fb923c, #ea580c)', boxShadow: '0 12px 32px -8px rgba(249,115,22,0.55)' }}
            >
              <LogIn className="w-4 h-4" /> Login / Sign up
            </button>
          </div>
        ) : (
          <>
            {/* Messages */}
            <main
              ref={scroller}
              onScroll={onScroll}
              className="flex-1 overflow-y-auto px-3 py-4 flex flex-col gap-2.5"
              aria-live="polite"
            >
              {loading && <div className="self-center text-sm font-semibold" style={{ color: '#4B5070' }}>Loading messages…</div>}
              {!loading && messages.length === 0 && (
                <div className="self-center w-[92%] rounded-2xl px-4 py-3 text-sm" style={{ background: '#FFEDD5', color: '#7C2D12' }}>
                  <b>Hello {student.name?.split(' ')[0] || 'there'}!</b> Ask anything about your course, batch timing, fees or a coding doubt. Our team will reply here.
                </div>
              )}
              {messages.map((m, i) => {
                const mine = m.from === 'student';
                const showDay = i === 0 || !sameDay(messages[i - 1].createdAt, m.createdAt);
                return (
                  <React.Fragment key={m._id}>
                    {showDay && (
                      <div className="self-center text-xs font-semibold px-3 py-1 rounded-xl" style={{ background: '#DDE1EC', color: '#374151' }}>
                        {fmtDayLabel(m.createdAt)}
                      </div>
                    )}
                    <div
                      className={`max-w-[80%] px-3 py-2.5 ${mine ? 'self-end' : 'self-start'}`}
                      style={{
                        background: mine ? '#FFEDD5' : '#FFFFFF',
                        borderRadius: mine ? '16px 4px 16px 16px' : '4px 16px 16px 16px'
                      }}
                    >
                      {!mine && <div className="text-[13px] font-bold" style={{ color: '#C2410C' }}>{m.staffName || 'Code Guru team'}</div>}
                      {m.photoId && <div className="mt-1 mb-1"><ChatPhoto id={m.photoId} /></div>}
                      {m.text && <div className="text-[15px] whitespace-pre-wrap break-words">{m.text}</div>}
                      <div className="text-[11px] text-right mt-0.5" style={{ color: '#4B5070' }}>
                        {fmtTime(m.createdAt)}{mine ? (m.readByStaff ? ' · Seen' : ' · Sent') : ''}
                      </div>
                    </div>
                  </React.Fragment>
                );
              })}
            </main>

            {error && (
              <div className="px-4 py-2 text-xs font-bold" style={{ background: '#FEE2E2', color: '#991B1B' }} role="alert">{error}</div>
            )}

            {photo && (
              <div className="flex items-center gap-3 px-4 py-2 bg-white" style={{ borderTop: '1px solid #E5E7F0' }}>
                <img src={photo} alt="Photo to send" className="h-14 w-14 object-cover rounded-lg" />
                <span className="text-xs font-semibold flex-1" style={{ color: '#4B5070' }}>Photo ready. Add a message or press send.</span>
                <button type="button" onClick={() => setPhoto('')} aria-label="Remove photo" className="w-9 h-9 rounded-full flex items-center justify-center cursor-pointer" style={{ background: '#F4F5FA' }}><X className="w-4 h-4" /></button>
              </div>
            )}

            {/* Composer */}
            <footer className="flex items-end gap-2 px-3 py-2.5 bg-white" style={{ borderTop: '1px solid #E5E7F0' }}>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                setError('');
                try { setPhoto(await shrinkPhoto(file)); } catch (err) { setError(err.message); }
              }} />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label="Add a photo"
                title="Send a photo (e.g. a screenshot of your code error)"
                className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center cursor-pointer"
                style={{ background: '#F4F5FA', color: '#EA580C' }}
              >
                <ImagePlus className="w-5 h-5" />
              </button>
              <label htmlFor="cg-chat-msg" className="sr-only">Message</label>
              <textarea
                id="cg-chat-msg"
                rows={1}
                value={text}
                maxLength={MAX_LEN}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Type a message"
                className="flex-1 resize-none px-4 py-2.5 text-[15px] focus:outline-none"
                style={{ border: '1px solid #E5E7F0', borderRadius: 22, background: '#F4F5FA', minHeight: 44, maxHeight: 128, fieldSizing: 'content' }}
              />
              <button
                type="button"
                onClick={send}
                disabled={sending || (!text.trim() && !photo)}
                aria-label="Send message"
                className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-white cursor-pointer disabled:opacity-50"
                style={{ background: 'linear-gradient(180deg, #fb923c, #ea580c)', boxShadow: '0 10px 24px -8px rgba(249,115,22,0.55)' }}
              >
                <Send className="w-5 h-5" />
              </button>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
