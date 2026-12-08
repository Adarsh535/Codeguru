/**
 * ============================================================================
 * VIEW: STUDENT CHAT INBOX (ChatViews.jsx)
 * ============================================================================
 * Two-pane inbox (module: chat): conversations on the left with unread
 * badges + search, the open conversation on the right with a composer.
 * Live: 'chat_updated' realtime ping, plus a 30 s fallback poll.
 * The backend limits threads to students inside the staff member's branch.
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MessageSquare, Search, Send, RefreshCw, UserPlus, X, ArrowLeft, Phone, ImagePlus } from 'lucide-react';
import { shrinkPhoto } from '../utils/shrinkPhoto';
import { chatModel } from '../models/chatModel';
import { useAuth } from '../context/AuthContext';
import { realtimeAdminService } from '../services/realtimeAdminService';

/** A private chat photo, loaded with the staff login; opens full size on click */
function ChatPhoto({ studentRef, id }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    let made = '';
    chatModel.photo(studentRef, id).then((u) => { made = u; if (alive) setUrl(u); else URL.revokeObjectURL(u); }).catch(() => alive && setFailed(true));
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [studentRef, id]);
  if (failed) return <div className="text-[11px] italic opacity-70">Photo no longer available</div>;
  if (!url) return <div className="w-40 h-28 rounded-xl bg-slate-200/70 animate-pulse" />;
  return <a href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt="Photo in chat" className="max-w-full max-h-64 rounded-xl" /></a>;
}

const POLL_MS = 30000;
const MAX_LEN = 2000;

const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs';

const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
const fmtTime = (d) => new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
const fmtDayLabel = (d) => {
  const now = new Date();
  if (sameDay(d, now)) return 'Today';
  if (sameDay(d, new Date(now.getTime() - 864e5))) return 'Yesterday';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};
const fmtListTime = (d) => (d ? (sameDay(d, new Date()) ? fmtTime(d) : new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })) : '');
const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';

/** Merge messages by _id, keep oldest → newest. */
const mergeMessages = (prev, next) => {
  const map = new Map(prev.map((m) => [String(m._id), m]));
  next.forEach((m) => map.set(String(m._id), m));
  return [...map.values()].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
};

function NewChatPicker({ onPick, onClose }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  useEffect(() => {
    const t = setTimeout(async () => {
      try { setRows(await chatModel.searchStudents(q.trim())); } catch { setRows([]); }
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="p-3 border-b border-slate-100 dark:border-slate-800 space-y-2">
      <div className="flex items-center gap-2">
        <input
          autoFocus
          className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:border-blue-500"
          placeholder="Find a student to message"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Close"><X className="w-4 h-4" /></button>
      </div>
      <div className="max-h-56 overflow-y-auto">
        {rows.length === 0 && <div className="px-2 py-1 text-[11px] font-semibold text-slate-400">No students found</div>}
        {rows.map((s) => (
          <button key={s._id} onClick={() => onPick(s)} className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100">{s.name}</div>
            <div className="text-[10px] font-semibold text-slate-400">{s.studentId || 'No ID'} · {s.phone} · {s.branchCode || '—'}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

function ThreadList({ threads, activeId, onOpen, q, setQ, unreadOnly, setUnreadOnly, loading, onRefresh, onNew }) {
  return (
    <>
      <div className="p-3 border-b border-slate-100 dark:border-slate-800 space-y-2">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:border-blue-500"
              placeholder="Search name, ID, phone"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <button onClick={onRefresh} className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer" title="Refresh" aria-label="Refresh">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button onClick={onNew} className="p-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white cursor-pointer" title="New chat" aria-label="New chat">
            <UserPlus className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="flex gap-1.5">
          <button onClick={() => setUnreadOnly(false)} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${!unreadOnly ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>All</button>
          <button onClick={() => setUnreadOnly(true)} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${unreadOnly ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>Unread</button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        {!loading && threads.length === 0 && (
          <div className="p-6 text-center text-xs font-semibold text-slate-400">{unreadOnly ? 'No unread conversations' : 'No conversations yet'}</div>
        )}
        {threads.map((t) => {
          const active = String(t.studentRef) === String(activeId);
          return (
            <button
              key={t.studentRef}
              onClick={() => onOpen(t)}
              className={`w-full text-left px-3 py-2.5 flex gap-2.5 border-b border-slate-50 dark:border-slate-800/60 cursor-pointer ${active ? 'bg-blue-50 dark:bg-blue-950/30' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'}`}
            >
              <div className="w-9 h-9 shrink-0 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-[11px] font-black">{initials(t.name)}</div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs truncate ${t.unread ? 'font-black text-slate-900 dark:text-white' : 'font-bold text-slate-800 dark:text-slate-100'}`}>{t.name}</span>
                  <span className="text-[10px] font-semibold text-slate-400 shrink-0">{fmtListTime(t.lastAt)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[11px] truncate ${t.unread ? 'font-bold text-slate-700 dark:text-slate-200' : 'font-semibold text-slate-400'}`}>
                    {t.lastFrom === 'staff' ? `${t.lastStaffName || 'Staff'}: ` : ''}{t.lastText}
                  </span>
                  {t.unread > 0 && <span className="shrink-0 min-w-[18px] h-[18px] px-1 rounded-full bg-blue-600 text-white text-[10px] font-black flex items-center justify-center">{t.unread > 99 ? '99+' : t.unread}</span>}
                </div>
                <div className="text-[10px] font-semibold text-slate-400">{t.studentId || 'No ID'} · {t.branchCode || '—'}</div>
              </div>
            </button>
          );
        })}
      </div>
    </>
  );
}

function Conversation({ student, canSend, onBack, onChanged, refreshKey }) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState('');
  const fileRef = useRef(null);
  const [sending, setSending] = useState(false);
  const scroller = useRef(null);
  const stickBottom = useRef(true);
  const lastAt = useRef(null);
  const sid = student._id || student.studentRef;
  const changedRef = useRef(onChanged);
  changedRef.current = onChanged;

  const fetchMessages = useCallback(async (initial = false) => {
    try {
      const res = await chatModel.thread(sid, initial ? null : lastAt.current);
      const rows = res.data || [];
      setMessages((prev) => {
        const merged = initial ? rows : mergeMessages(prev, rows);
        if (merged.length) lastAt.current = merged[merged.length - 1].createdAt;
        return merged;
      });
      setError('');
      if (rows.some((m) => m.from === 'student')) changedRef.current?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [sid]);

  useEffect(() => {
    setMessages([]);
    setLoading(true);
    lastAt.current = null;
    stickBottom.current = true;
    fetchMessages(true);
  }, [sid, fetchMessages]);

  // Realtime ping / fallback poll from the parent
  useEffect(() => {
    if (refreshKey) fetchMessages(false);
  }, [refreshKey, fetchMessages]);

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
    setSending(true);
    setError('');
    try {
      const msg = await chatModel.send(sid, body, photo);
      stickBottom.current = true;
      setMessages((prev) => {
        const merged = mergeMessages(prev, [msg]);
        lastAt.current = merged[merged.length - 1].createdAt;
        return merged;
      });
      setText('');
      setPhoto('');
      changedRef.current?.();
    } catch (err) {
      setError(err.message);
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

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
        <button onClick={onBack} className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" aria-label="Back"><ArrowLeft className="w-4 h-4" /></button>
        <div className="w-9 h-9 rounded-full bg-indigo-600 text-white flex items-center justify-center text-[11px] font-black">{initials(student.name)}</div>
        <div className="min-w-0">
          <div className="text-sm font-black text-slate-900 dark:text-white truncate">{student.name}</div>
          <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-2">
            <span>{student.studentId || 'No ID'}</span>
            {student.phone && <a href={`tel:${student.phone}`} className="flex items-center gap-1 hover:text-blue-600"><Phone className="w-3 h-3" />{student.phone}</a>}
            {student.branchCode && <span>· {student.branchCode}</span>}
          </div>
        </div>
      </div>

      <div ref={scroller} onScroll={onScroll} className="flex-1 overflow-y-auto px-4 py-3 space-y-2 bg-slate-50 dark:bg-slate-950/40">
        {loading && <div className="text-center text-xs font-semibold text-slate-400 py-6">Loading…</div>}
        {!loading && messages.length === 0 && <div className="text-center text-xs font-semibold text-slate-400 py-6">No messages yet. Say hello.</div>}
        {messages.map((m, i) => {
          const mine = m.from === 'staff';
          const showDay = i === 0 || !sameDay(messages[i - 1].createdAt, m.createdAt);
          return (
            <React.Fragment key={m._id}>
              {showDay && (
                <div className="flex justify-center py-1">
                  <span className="px-3 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300">{fmtDayLabel(m.createdAt)}</span>
                </div>
              )}
              <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[78%] px-3 py-2 ${mine ? 'bg-blue-600 text-white rounded-2xl rounded-tr-md' : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-2xl rounded-tl-md border border-slate-100 dark:border-slate-700'}`}>
                  {mine && <div className="text-[10px] font-black text-blue-100 mb-0.5">{m.staffName}</div>}
                  {m.photoId && <div className="my-1"><ChatPhoto studentRef={sid} id={m.photoId} /></div>}
                  {m.text && <div className="text-xs font-medium whitespace-pre-wrap break-words">{m.text}</div>}
                  <div className={`text-[10px] mt-1 text-right ${mine ? 'text-blue-100' : 'text-slate-400'}`}>
                    {fmtTime(m.createdAt)}{mine ? (m.readByStudent ? ' · Seen' : ' · Sent') : ''}
                  </div>
                </div>
              </div>
            </React.Fragment>
          );
        })}
      </div>

      {error && <div className="px-4 py-1.5 text-[11px] font-bold text-rose-600 bg-rose-50 border-t border-rose-100">{error}</div>}
      {canSend && photo && (
        <div className="px-3 pt-2 flex items-center gap-2 border-t border-slate-100 dark:border-slate-800">
          <img src={photo} alt="Photo to send" className="h-12 w-12 object-cover rounded-lg" />
          <span className="text-[11px] font-semibold text-slate-500 flex-1">Photo ready to send</span>
          <button onClick={() => setPhoto('')} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer" aria-label="Remove photo"><X className="w-4 h-4" /></button>
        </div>
      )}
      {canSend ? (
        <div className="p-3 border-t border-slate-100 dark:border-slate-800 flex items-end gap-2">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            setError('');
            try { setPhoto(await shrinkPhoto(file)); } catch (err) { setError(err.message); }
          }} />
          <button onClick={() => fileRef.current?.click()} className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 hover:bg-slate-50 cursor-pointer" aria-label="Add a photo" title="Send a photo"><ImagePlus className="w-4 h-4" /></button>
          <textarea
            rows={1}
            value={text}
            maxLength={MAX_LEN}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Type a reply… (Enter to send, Shift+Enter for a new line)"
            className="flex-1 resize-none max-h-32 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold focus:outline-none focus:border-blue-500"
            style={{ fieldSizing: 'content' }}
          />
          <button onClick={send} disabled={sending || (!text.trim() && !photo)} className="p-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer" aria-label="Send">
            <Send className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="p-3 border-t border-slate-100 dark:border-slate-800 text-[11px] font-semibold text-slate-400 text-center">You can read this chat but not reply.</div>
      )}
    </div>
  );
}

export function ChatInboxView() {
  const { can } = useAuth();
  const [threads, setThreads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [active, setActive] = useState(null);
  const [picking, setPicking] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const loadThreads = useCallback(async () => {
    try {
      setThreads(await chatModel.threads({ q: query, unread: unreadOnly }));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [query, unreadOnly]);

  useEffect(() => { setLoading(true); loadThreads(); }, [loadThreads]);

  // Live updates + fallback poll
  useEffect(() => {
    const refresh = () => { loadThreads(); setTick((n) => n + 1); };
    const unsubscribe = realtimeAdminService.subscribe('chat_updated', refresh);
    const timer = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, POLL_MS);
    return () => { unsubscribe?.(); clearInterval(timer); };
  }, [loadThreads]);

  const open = (t) => {
    setActive({ _id: t.studentRef, name: t.name, studentId: t.studentId, phone: t.phone, branchCode: t.branchCode });
    setThreads((prev) => prev.map((x) => (String(x.studentRef) === String(t.studentRef) ? { ...x, unread: 0 } : x)));
  };

  const totalUnread = threads.reduce((n, t) => n + (t.unread || 0), 0);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
            Student Chat
            {totalUnread > 0 && <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-black">{totalUnread} unread</span>}
          </h2>
          <p className="text-[11px] font-semibold text-slate-500">Questions students send from the website. Replies show up on their /chat page.</p>
        </div>
      </div>
      {error && <div className="px-3 py-2 rounded-xl text-xs font-bold bg-rose-50 text-rose-700 border border-rose-100">{error}</div>}

      <div className={`${card} overflow-hidden grid grid-cols-1 lg:grid-cols-[320px_1fr] h-[calc(100vh-210px)] min-h-[480px]`}>
        <div className={`flex flex-col min-h-0 border-r border-slate-100 dark:border-slate-800 ${active ? 'hidden lg:flex' : 'flex'}`}>
          {picking && (
            <NewChatPicker
              onClose={() => setPicking(false)}
              onPick={(s) => { setPicking(false); setActive({ _id: s._id, name: s.name, studentId: s.studentId, phone: s.phone, branchCode: s.branchCode }); }}
            />
          )}
          <ThreadList
            threads={threads}
            activeId={active?._id}
            onOpen={open}
            q={q}
            setQ={setQ}
            unreadOnly={unreadOnly}
            setUnreadOnly={setUnreadOnly}
            loading={loading}
            onRefresh={() => { setLoading(true); loadThreads(); }}
            onNew={() => setPicking((v) => !v)}
          />
        </div>
        <div className={`min-h-0 ${active ? 'flex flex-col' : 'hidden lg:flex lg:flex-col'}`}>
          {active ? (
            <Conversation
              key={active._id}
              student={active}
              canSend={can('chat', 'add')}
              onBack={() => setActive(null)}
              onChanged={loadThreads}
              refreshKey={tick}
            />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-slate-400">
              <MessageSquare className="w-10 h-10 mb-2" />
              <div className="text-xs font-bold">Choose a conversation</div>
              <div className="text-[11px] font-semibold">or start a new one with the + button</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default ChatInboxView;
