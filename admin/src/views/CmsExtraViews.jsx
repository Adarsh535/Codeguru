/**
 * Website settings (top announcement bar) and site-wide SEO.
 * Both save to the Settings document through /api/admin/settings; the public
 * website reads them in its root layout (refreshes within about a minute).
 * Course and city pages keep their own SEO and are not changed here.
 */
import React, { useEffect, useState } from 'react';
import {
  Globe, Search, Save, CheckCircle2, Share2, Key, Monitor, Smartphone,
  AlertCircle, Megaphone, ShieldAlert, Loader2
} from 'lucide-react';
import { systemModel } from '../models/systemModel';
import { useAuth } from '../context/AuthContext';

const SITE = 'https://codegurru.in';

// What the website uses when a field is left empty (same as frontend/src/app/layout.jsx)
const SEO_DEFAULTS = {
  title: 'CodeGurru | IT Training, Software Development & Laptop Repair',
  description: 'Code Gurru (UKVK Services Technologies Private Limited) is Uttar Pradesh’s premier IT ecosystem founded by Kishan Pandey. Offering 100% placement IT bootcamps (MERN, Python AI, Java, C++ DSA), custom software engineering & same-day laptop repair in Ayodhya & Lucknow.',
  keywords: 'CodeGurru, Code Gurru, CodeGurru Ayodhya, CodeGurru Lucknow, Best IT Training Institute Ayodhya, …',
  canonicalUrl: SITE,
  ogTitle: 'CodeGurru | Best IT Training, Software Development & Laptop Repair',
  ogDescription: 'Code Gurru delivers job-oriented IT bootcamps (MERN, Python AI, Java), bespoke software development, and rapid computer/laptop repair across Uttar Pradesh.',
  ogImage: '/logo.png'
};

const EMPTY_SEO = {
  title: '', description: '', keywords: '', canonicalUrl: '',
  ogTitle: '', ogDescription: '', ogImage: '', twitterCard: 'summary_large_image',
  googleSiteVerification: '', googleAnalyticsId: '', robotsIndex: true, robotsFollow: true
};

function useSettings() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    systemModel.getSettings().then((res) => {
      if (!alive) return;
      if (res?.success) setData(res.data || {});
      else setError('Could not load settings. Check the server and try again.');
    });
    return () => { alive = false; };
  }, []);
  return { data, setData, error };
}

function SaveBar({ saving, msg, onSave, disabled, label, note }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 bg-slate-900 text-white rounded-3xl shadow-xl">
      <div className="space-y-0.5">
        <div className="font-black text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" /> {label}
        </div>
        <div className="text-xs text-slate-400 font-semibold">{note}</div>
        {msg && (
          <div className={`text-xs font-bold mt-1 flex items-center gap-1 ${msg.ok ? 'text-emerald-300' : 'text-rose-300'}`}>
            {msg.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />} {msg.text}
          </div>
        )}
      </div>
      <button
        onClick={onSave}
        disabled={disabled || saving}
        className="px-6 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black text-xs shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer shrink-0"
      >
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {saving ? 'Saving…' : 'Save'}
      </button>
    </div>
  );
}

function Loading({ error }) {
  return (
    <div className={`p-10 bg-white rounded-3xl border text-center text-xs font-bold ${error ? 'border-rose-200 text-rose-600' : 'border-slate-200 text-slate-400'}`}>
      {error || 'Loading settings…'}
    </div>
  );
}

// ==========================================
// WEBSITE SETTINGS VIEW
// ==========================================
export function WebsiteSettingsView() {
  const { can } = useAuth();
  const canEdit = can('website', 'edit');
  const { data, setData, error } = useSettings();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    if (!data) return;
    const a = data.announcement || {};
    setForm({
      enabled: Boolean(a.enabled),
      text: a.text || '',
      link: a.link || '',
      showMyBatchNav: data.showMyBatchNav !== false
    });
  }, [data]);

  if (!form) return <div className="max-w-4xl"><Loading error={error} /></div>;

  const set = (k) => (e) => { setMsg(null); setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })); };

  const save = async () => {
    if (form.enabled && !form.text.trim()) { setMsg({ ok: false, text: 'Write the announcement text first.' }); return; }
    setSaving(true);
    const res = await systemModel.updateSettings({
      announcement: { enabled: form.enabled, text: form.text, link: form.link },
      showMyBatchNav: form.showMyBatchNav
    });
    setSaving(false);
    if (res?.success) {
      setData(res.data);
      setMsg({ ok: true, text: 'Saved. The website shows it within about a minute.' });
    } else setMsg({ ok: false, text: res?.message || 'Could not save.' });
  };

  const isExternal = /^https?:\/\//i.test(form.link);

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-6">
        <div>
          <h1 className="text-xl font-black text-slate-900 flex items-center gap-2"><Globe className="w-5 h-5 text-blue-600" /> Website Settings</h1>
          <p className="text-xs font-semibold text-slate-500">Top announcement bar and menu options on the public website</p>
        </div>

        <div className="space-y-4 text-xs font-medium">
          <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-200/80">
            <div>
              <div className="font-extrabold text-slate-900 flex items-center gap-1.5"><Megaphone className="w-4 h-4 text-amber-500" /> Show announcement bar</div>
              <div className="text-[11px] text-slate-500">A thin bar under the header on every page (for admissions, offers, holidays)</div>
            </div>
            <input type="checkbox" checked={form.enabled} onChange={set('enabled')} disabled={!canEdit} className="w-4 h-4 accent-blue-600 cursor-pointer" />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-bold text-slate-700">Announcement text</label>
              <span className={`text-[10px] font-mono font-bold ${form.text.length > 160 ? 'text-amber-600' : 'text-slate-400'}`}>{form.text.length} / 200</span>
            </div>
            <input
              type="text" maxLength={200} value={form.text} onChange={set('text')} disabled={!canEdit}
              placeholder="e.g. Admissions open for the January batch. Call 9670912923"
              className="w-full p-3 rounded-2xl border border-slate-200 focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Link when clicked (optional)</label>
            <input
              type="text" maxLength={300} value={form.link} onChange={set('link')} disabled={!canEdit}
              placeholder="/courses  or  https://wa.me/919670912923"
              className="w-full p-3 rounded-2xl border border-slate-200 focus:outline-none focus:border-blue-500 font-mono"
            />
            <p className="text-[10px] text-slate-400 mt-1">A page of the site (starting with /) or a full web address. Leave empty for plain text.</p>
          </div>

          <div>
            <div className="font-bold text-slate-700 mb-1">Preview</div>
            {form.enabled && form.text.trim() ? (
              <div className="rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-center text-[12px] font-bold px-4 py-2">
                {form.text} {form.link && <span className="underline ml-1">{isExternal ? 'Open →' : 'Know more →'}</span>}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 text-slate-400 text-center text-[11px] font-semibold px-4 py-2">Bar is hidden</div>
            )}
          </div>

          <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-200/80">
            <div>
              <div className="font-extrabold text-slate-900">Show “My Batch” in the website menu</div>
              <div className="text-[11px] text-slate-500">Students open their portal (attendance, fees, ID card) from here</div>
            </div>
            <input type="checkbox" checked={form.showMyBatchNav} onChange={set('showMyBatchNav')} disabled={!canEdit} className="w-4 h-4 accent-blue-600 cursor-pointer" />
          </div>

          <p className="text-[11px] text-slate-500">Office phone and email are in <b>Settings</b>.</p>
        </div>
      </div>

      <SaveBar
        saving={saving} msg={msg} onSave={save} disabled={!canEdit}
        label="Save website settings"
        note={canEdit ? 'Changes go live on the website within about a minute' : 'You can view these settings but not change them'}
      />
    </div>
  );
}

// ==========================================
// SITE-WIDE SEO VIEW
// ==========================================
function Field({ label, hint, count, max, children }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <label className="font-bold text-slate-700">{label}</label>
        {max ? <span className={`text-[10px] font-mono font-bold ${count > max ? 'text-amber-600' : 'text-slate-400'}`}>{count} / {max}</span> : null}
      </div>
      {children}
      {hint && <p className="text-[10px] text-slate-400 mt-1">{hint}</p>}
    </div>
  );
}

const inputCls = 'w-full p-3 rounded-2xl border border-slate-200 focus:outline-none focus:border-blue-500 text-slate-800 disabled:bg-slate-50';

export function SeoSettingsView() {
  const { can } = useAuth();
  const canEdit = can('website', 'edit');
  const { data, setData, error } = useSettings();
  const [seo, setSeo] = useState(null);
  const [previewDevice, setPreviewDevice] = useState('desktop');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    if (data) setSeo({ ...EMPTY_SEO, ...(data.seo || {}) });
  }, [data]);

  if (!seo) return <div className="max-w-5xl"><Loading error={error} /></div>;

  const set = (k) => (e) => { setMsg(null); setSeo((s) => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })); };
  const eff = (k) => (seo[k] || '').trim() || SEO_DEFAULTS[k] || '';

  // Simple health check on what the website will actually use
  const checks = [
    { ok: eff('title').length >= 30 && eff('title').length <= 65, text: 'Title is 30–65 characters' },
    { ok: eff('description').length >= 110 && eff('description').length <= 170, text: 'Description is 110–170 characters' },
    { ok: Boolean(eff('ogImage')), text: 'Share image is set' },
    { ok: Boolean(seo.googleSiteVerification), text: 'Google Search Console verified' },
    { ok: Boolean(seo.googleAnalyticsId), text: 'Google Analytics connected' },
    { ok: seo.robotsIndex && seo.robotsFollow, text: 'Google is allowed to index the site' }
  ];
  const score = Math.round((checks.filter((c) => c.ok).length / checks.length) * 100);

  const save = async () => {
    if (!seo.robotsIndex && !window.confirm('With “index” off, Google will remove the website from search results. Save anyway?')) return;
    setSaving(true);
    const res = await systemModel.updateSettings({ seo });
    setSaving(false);
    if (res?.success) {
      setData(res.data);
      setMsg({ ok: true, text: 'Saved. The website uses it within about a minute.' });
    } else setMsg({ ok: false, text: res?.message || 'Could not save.' });
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-1">
          <h1 className="text-xl font-black text-slate-900 tracking-tight">Website SEO</h1>
          <p className="text-xs font-semibold text-slate-500">Search title, description, social share preview and Google tools for the whole site.</p>
          <p className="text-[11px] font-semibold text-slate-400">Leave a field empty to keep the current default. Course and city pages keep their own SEO.</p>
        </div>
        <div className="bg-slate-50 border border-slate-200/80 p-4 rounded-2xl flex items-center gap-4 shrink-0">
          <div className={`w-14 h-14 rounded-full flex items-center justify-center font-black text-lg ${score >= 80 ? 'bg-emerald-100 text-emerald-700' : score >= 50 ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'}`}>
            {score}%
          </div>
          <ul className="space-y-0.5 text-[11px] font-semibold">
            {checks.map((c) => (
              <li key={c.text} className={c.ok ? 'text-emerald-700' : 'text-slate-400'}>{c.ok ? '✓' : '○'} {c.text}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* Google preview */}
      <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Search className="w-4 h-4 text-blue-600" />
            <h2 className="text-sm font-extrabold text-slate-900">How the home page looks on Google</h2>
          </div>
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
            {[['desktop', Monitor, 'Desktop'], ['mobile', Smartphone, 'Mobile']].map(([k, Icon, l]) => (
              <button key={k} onClick={() => setPreviewDevice(k)}
                className={`px-3 py-1 rounded-lg text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer ${previewDevice === k ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-900'}`}>
                <Icon className="w-3.5 h-3.5" /> {l}
              </button>
            ))}
          </div>
        </div>
        <div className={`p-4 bg-[#ffffff] border border-[#dadce0] rounded-2xl font-sans transition-all ${previewDevice === 'mobile' ? 'max-w-md mx-auto' : 'w-full'}`}>
          <div className="text-xs mb-1 text-[#202124] font-semibold truncate">{eff('canonicalUrl')}</div>
          <h3 className="text-base sm:text-lg font-normal text-[#1a0dab] leading-snug truncate">{eff('title')}</h3>
          <p className="text-xs text-[#4d5156] leading-relaxed mt-1 line-clamp-2">{eff('description')}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Search className="w-4 h-4 text-blue-600" />
            <h2 className="text-sm font-black text-slate-900">1. Search title and description</h2>
          </div>
          <div className="space-y-4 text-xs font-medium">
            <Field label="Home page title" count={seo.title.length} max={65} hint="50–60 characters works best on Google.">
              <input type="text" maxLength={90} value={seo.title} onChange={set('title')} disabled={!canEdit} placeholder={SEO_DEFAULTS.title} className={`${inputCls} font-semibold`} />
            </Field>
            <Field label="Description" count={seo.description.length} max={170} hint="Say what you teach and where (Ayodhya, Lucknow).">
              <textarea rows={3} maxLength={300} value={seo.description} onChange={set('description')} disabled={!canEdit} placeholder={SEO_DEFAULTS.description} className={inputCls} />
            </Field>
            <Field label="Keywords (comma separated)" hint="Google mostly ignores keywords. Empty keeps the current list.">
              <textarea rows={2} maxLength={1500} value={seo.keywords} onChange={set('keywords')} disabled={!canEdit} placeholder={SEO_DEFAULTS.keywords} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Canonical URL" hint="The main address of the site.">
              <input type="text" maxLength={300} value={seo.canonicalUrl} onChange={set('canonicalUrl')} disabled={!canEdit} placeholder={SITE} className={`${inputCls} font-mono text-[11px]`} />
            </Field>
          </div>
        </div>

        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Share2 className="w-4 h-4 text-emerald-600" />
            <h2 className="text-sm font-black text-slate-900">2. WhatsApp / Facebook share preview</h2>
          </div>
          <div className="space-y-4 text-xs font-medium">
            <Field label="Share title">
              <input type="text" maxLength={120} value={seo.ogTitle} onChange={set('ogTitle')} disabled={!canEdit} placeholder={SEO_DEFAULTS.ogTitle} className={`${inputCls} font-semibold`} />
            </Field>
            <Field label="Share description">
              <textarea rows={2} maxLength={300} value={seo.ogDescription} onChange={set('ogDescription')} disabled={!canEdit} placeholder={SEO_DEFAULTS.ogDescription} className={inputCls} />
            </Field>
            <Field label="Share image URL" hint="1200×630 px works best. A full https:// address or a site path like /logo.png.">
              <input type="text" maxLength={500} value={seo.ogImage} onChange={set('ogImage')} disabled={!canEdit} placeholder={SEO_DEFAULTS.ogImage} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Twitter / X card">
              <select value={seo.twitterCard} onChange={set('twitterCard')} disabled={!canEdit} className={`${inputCls} bg-white font-semibold`}>
                <option value="summary_large_image">Large image (recommended)</option>
                <option value="summary">Small image</option>
              </select>
            </Field>
          </div>
        </div>

        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Key className="w-4 h-4 text-purple-600" />
            <h2 className="text-sm font-black text-slate-900">3. Google Search Console and Analytics</h2>
          </div>
          <div className="space-y-4 text-xs font-medium">
            <Field label="Search Console verification code" hint="Paste the HTML-tag code from Search Console. The whole <meta> tag also works.">
              <input type="text" maxLength={400} value={seo.googleSiteVerification} onChange={set('googleSiteVerification')} disabled={!canEdit} placeholder="e.g. AbC123xyz…" className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Google Analytics 4 ID" hint="Looks like G-XXXXXXXXXX. Empty = no Analytics script on the site.">
              <input type="text" maxLength={30} value={seo.googleAnalyticsId} onChange={set('googleAnalyticsId')} disabled={!canEdit} placeholder="G-XXXXXXXXXX" className={`${inputCls} font-mono uppercase`} />
            </Field>
          </div>
        </div>

        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-2xs space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <ShieldAlert className="w-4 h-4 text-indigo-600" />
            <h2 className="text-sm font-black text-slate-900">4. Google indexing</h2>
          </div>
          <div className="space-y-3 text-xs font-medium">
            <label className="flex items-center justify-between p-3 bg-slate-50 rounded-2xl border border-slate-200 cursor-pointer">
              <span>
                <span className="font-extrabold text-slate-900 block">Allow Google to show the site (index)</span>
                <span className="text-[11px] text-slate-500">Keep this on. Off removes the site from Google search.</span>
              </span>
              <input type="checkbox" checked={seo.robotsIndex} onChange={set('robotsIndex')} disabled={!canEdit} className="w-4 h-4 accent-blue-600" />
            </label>
            <label className="flex items-center justify-between p-3 bg-slate-50 rounded-2xl border border-slate-200 cursor-pointer">
              <span>
                <span className="font-extrabold text-slate-900 block">Allow Google to follow links (follow)</span>
                <span className="text-[11px] text-slate-500">Lets Google find the course and city pages.</span>
              </span>
              <input type="checkbox" checked={seo.robotsFollow} onChange={set('robotsFollow')} disabled={!canEdit} className="w-4 h-4 accent-blue-600" />
            </label>
            {!seo.robotsIndex && (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 font-bold text-[11px] flex items-start gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" /> Google will drop the website from search results while this is off.
              </div>
            )}
            <p className="text-[11px] text-slate-500">The organisation details for Google (address, founder, courses) are already built into the website.</p>
          </div>
        </div>
      </div>

      <SaveBar
        saving={saving} msg={msg} onSave={save} disabled={!canEdit}
        label="Save SEO settings"
        note={canEdit ? 'The website picks these up within about a minute' : 'You can view these settings but not change them'}
      />
    </div>
  );
}
