/**
 * NOTIFICATIONS: live work queue for this staff member.
 * Built from the records (see backend notificationsController): an item leaves
 * the list once it is handled, so there is nothing to "mark as read".
 */
import React from 'react';
import {
  Bell, UserCheck, IndianRupee, ClipboardCheck, Users, MessageSquare, Wallet,
  CalendarOff, RefreshCw, ArrowRight, CheckCircle2, AlertCircle, Contact2
} from 'lucide-react';
import { useWorkQueue } from '../controllers/useWorkQueue';

const ICONS = {
  admissions: UserCheck, fees: IndianRupee, attendance: ClipboardCheck, leave: CalendarOff,
  leads: Users, chat: MessageSquare, salary: Wallet, idcards: Contact2
};
const TONES = {
  amber: 'bg-amber-50 text-amber-700 border-amber-200',
  rose: 'bg-rose-50 text-rose-700 border-rose-200',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  blue: 'bg-blue-50 text-blue-700 border-blue-200',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  violet: 'bg-violet-50 text-violet-700 border-violet-200',
  teal: 'bg-teal-50 text-teal-700 border-teal-200'
};

const ago = (at) => {
  if (!at) return '';
  const ms = Date.now() - new Date(at).getTime();
  if (Number.isNaN(ms)) return '';
  const m = Math.round(ms / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 31) return `${d} day${d > 1 ? 's' : ''} ago`;
  return new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

export default function NotificationsView({ onNavigate }) {
  const { data, error, loading, reload } = useWorkQueue();
  const groups = data?.groups || [];
  const open = groups.filter((g) => g.count > 0);
  const clear = groups.filter((g) => !g.count);
  const go = (tab) => onNavigate && onNavigate(tab);

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center">
            <Bell className="w-5 h-5 text-rose-600" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">Notifications</h1>
            <p className="text-xs font-semibold text-slate-500">Work waiting for you, live from the records. Items go away once handled.</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {data && (
            <span className={`px-3 py-1.5 rounded-xl text-xs font-black border ${data.total ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
              {data.total ? `${data.total} pending` : 'All clear'}
            </span>
          )}
          <button onClick={reload} className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer" title="Refresh">
            <RefreshCw className={`w-4 h-4 text-slate-600 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
          <AlertCircle className="w-4 h-4" /> {error}
        </div>
      )}

      {!data && !error && (
        <div className="p-10 bg-white rounded-3xl border border-slate-200 text-center text-xs font-bold text-slate-400">Loading…</div>
      )}

      {data && groups.length === 0 && (
        <div className="p-10 bg-white rounded-3xl border border-slate-200 text-center text-xs font-bold text-slate-500">
          Your role has no work queues here.
        </div>
      )}

      {data && open.length === 0 && groups.length > 0 && (
        <div className="p-10 bg-white rounded-3xl border border-emerald-200 text-center flex flex-col items-center gap-2">
          <CheckCircle2 className="w-10 h-10 text-emerald-500" />
          <div className="text-sm font-black text-slate-900">Nothing pending</div>
          <div className="text-xs text-slate-500">New admissions, overdue fees, punch-ins, leads and messages will show up here.</div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {open.map((g) => {
          const Icon = ICONS[g.key] || Bell;
          return (
            <div key={g.key} className="bg-white rounded-3xl border border-slate-200/80 shadow-2xs overflow-hidden flex flex-col">
              <div className="p-5 flex items-start justify-between gap-3 border-b border-slate-100">
                <div className="flex items-start gap-3">
                  <div className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${TONES[g.tone] || TONES.blue}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-black text-slate-900">{g.title}</div>
                    <div className="text-[11px] font-semibold text-slate-500">
                      {g.action}
                      {g.amount ? ` · ₹${Number(g.amount).toLocaleString('en-IN')} total` : ''}
                      {g.threads ? ` · ${g.threads} conversation${g.threads > 1 ? 's' : ''}` : ''}
                    </div>
                  </div>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-xs font-black border ${TONES[g.tone] || TONES.blue}`}>{g.count}</span>
              </div>
              <ul className="divide-y divide-slate-100 flex-1">
                {g.items.map((it) => (
                  <li key={it.id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 truncate">{it.title}</div>
                      {it.sub && <div className="text-[11px] text-slate-500 truncate">{it.sub}</div>}
                    </div>
                    <span className="text-[10px] font-semibold text-slate-400 shrink-0">{ago(it.at)}</span>
                  </li>
                ))}
              </ul>
              <button onClick={() => go(g.tab)} className="px-5 py-3 text-xs font-black text-blue-600 hover:bg-blue-50 flex items-center justify-between border-t border-slate-100 cursor-pointer">
                {g.count > g.items.length ? `Open all ${g.count}` : 'Open'} <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>

      {clear.length > 0 && open.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {clear.map((g) => (
            <span key={g.key} className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-700 text-[11px] font-bold flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> {g.title}: none
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
