/**
 * Talk history for one lead: who spoke to the student, what the student said,
 * and status changes. Staff add a new entry (and can change the status) here.
 */
import React, { useState } from 'react';
import { MessageSquare, Send, ArrowRight, Calendar } from 'lucide-react';
import { callingModel } from '../models/callingModel';

export const CALL_RESULTS = [
  { key: 'interested', label: 'Interested', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { key: 'call_later', label: 'Call later', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  { key: 'not_picked', label: 'Did not pick', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
  { key: 'not_interested', label: 'Not interested', cls: 'bg-rose-50 text-rose-600 border-rose-200' },
  { key: 'counselling_ready', label: 'Ready for counselling', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' }
];
const RESULT = Object.fromEntries(CALL_RESULTS.map((r) => [r.key, r]));
const LEAD_STATUSES = ['New', 'Contacted', 'In Progress', 'Enrolled'];

export const talkTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  const time = d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  return sameDay ? `Today, ${time}` : `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}, ${time}`;
};

/** Newest first */
export const talkEntries = (lead) => [...(Array.isArray(lead?.calls) ? lead.calls : [])].reverse();

export default function LeadTalkHistory({ lead, onSaved, canEdit = true }) {
  const [note, setNote] = useState('');
  const [result, setResult] = useState('');
  const [leadStatus, setLeadStatus] = useState(lead.status || 'New');
  const [followUp, setFollowUp] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  const entries = talkEntries(lead);
  const statusChanged = leadStatus !== (lead.status || 'New');
  const canSave = !saving && (note.trim() || result || statusChanged);

  const save = async (e) => {
    e.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setMsg(null);
    try {
      await callingModel.logCall(lead.id || lead._id, {
        note: note.trim(),
        status: result,
        leadStatus: statusChanged ? leadStatus : '',
        followUpAt: followUp ? new Date(followUp).toISOString() : ''
      });
      setNote('');
      setResult('');
      setFollowUp('');
      setMsg({ ok: true, text: 'Saved in history' });
      await onSaved?.();
    } catch (err) {
      setMsg({ ok: false, text: err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`grid gap-4 border-t border-slate-100 pt-4 ${canEdit ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]' : ''}`}>
      {/* NEW ENTRY (only roles that may edit leads) */}
      {canEdit && <form onSubmit={save} className="space-y-3">
        <p className="text-[11px] font-black uppercase tracking-wide text-slate-500">Add talk</p>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          rows={3}
          placeholder="What did the student say?"
          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 outline-none focus:border-blue-400 focus:bg-white resize-y"
        />
        <div className="flex flex-wrap gap-1.5">
          {CALL_RESULTS.map((r) => (
            <button
              type="button"
              key={r.key}
              onClick={() => setResult(result === r.key ? '' : r.key)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition-all ${
                result === r.key ? r.cls + ' ring-2 ring-offset-1 ring-blue-300' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-[11px] font-bold text-slate-500 space-y-1">
            <span className="block">Status</span>
            <select
              value={leadStatus}
              onChange={(e) => setLeadStatus(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 outline-none cursor-pointer"
            >
              {LEAD_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="text-[11px] font-bold text-slate-500 space-y-1">
            <span className="block">Next call (optional)</span>
            <input
              type="datetime-local"
              value={followUp}
              onChange={(e) => setFollowUp(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={!canSave}
            className="ml-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-extrabold cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
        {msg && <p className={`text-[11px] font-bold ${msg.ok ? 'text-emerald-600' : 'text-rose-600'}`}>{msg.text}</p>}
      </form>}

      {/* HISTORY */}
      <div className="space-y-2 min-w-0">
        <p className="text-[11px] font-black uppercase tracking-wide text-slate-500">History ({entries.length})</p>
        {entries.length === 0 ? (
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-400 bg-slate-50 rounded-xl p-3 border border-dashed border-slate-200">
            <MessageSquare className="w-4 h-4" /> No one has talked to this student yet.
          </div>
        ) : (
          <ol className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {entries.map((c, i) => (
              <li key={i} className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 space-y-1">
                <div className="flex items-center gap-2 flex-wrap text-[11px]">
                  <span className="font-extrabold text-slate-900">{c.byName || 'Staff'}</span>
                  <span className="text-slate-400 font-semibold">{talkTime(c.at)}</span>
                  {c.status && RESULT[c.status] && (
                    <span className={`px-2 py-0.5 rounded-full font-bold border ${RESULT[c.status].cls}`}>{RESULT[c.status].label}</span>
                  )}
                  {c.leadStatus && (
                    <span className="inline-flex items-center gap-1 font-bold text-slate-600">
                      {c.fromStatus || 'New'} <ArrowRight className="w-3 h-3" /> {c.leadStatus}
                    </span>
                  )}
                </div>
                {c.note && <p className="text-xs text-slate-700 font-medium whitespace-pre-wrap break-words">"{c.note}"</p>}
                {c.followUpAt && (
                  <p className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
                    <Calendar className="w-3 h-3" /> Next call: {talkTime(c.followUpAt)}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
