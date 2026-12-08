/**
 * ============================================================================
 * CONTROLLER: SYSTEM SETTINGS (settingsController.js)
 * ============================================================================
 * Handles fetching and updating dynamic system configuration in MongoDB.
 */

import { Settings } from '../../models/Settings.js';
import { recordAuditLog } from '../../services/auditService.js';

export const getSettings = async (req, res) => {
  try {
    let settings = await Settings.findOne();
    if (!settings) {
      settings = await Settings.create({
        adminPhone: '9670912923',
        adminEmail: 'info@codegurru.in',
        siteTitle: 'CodeGurru Student Placement & Learning Platform',
        whatsappNotificationEnabled: true,
        autoWhatsappRedirect: true,
        showMyBatchNav: true
      });
    }
    // Public callers must not receive admin contact PII; only authenticated
    // admins (req.admin set by requireAdmin on /admin/settings) get the full doc.
    if (!req.admin) {
      const obj = settings.toObject ? settings.toObject() : { ...settings };
      delete obj.adminPhone;
      delete obj.adminEmail;
      return res.status(200).json({ success: true, data: obj });
    }
    return res.status(200).json({ success: true, data: settings });
  } catch (err) {
    console.error('Error fetching settings:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch settings',
      data: { whatsappNotificationEnabled: true, showMyBatchNav: true }
    });
  }
};

// ---- website + SEO input checks ----
const str = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
// Absolute http(s) URL or a site path like /logo.png; '' clears it
const urlOrPath = (v, max = 500) => {
  const s = str(v, max);
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  try {
    const u = new URL(s);
    return (u.protocol === 'https:' || u.protocol === 'http:') ? u.toString() : null;
  } catch { return null; }
};
// Accepts the bare token, 'google-site-verification=TOKEN' or the whole <meta> tag
const verificationToken = (v) => {
  let s = str(v, 400);
  if (!s) return '';
  const m = s.match(/content=["']([^"']+)["']/i);
  if (m) s = m[1];
  s = s.replace(/^google-site-verification[=:]\s*/i, '').trim();
  return /^[A-Za-z0-9_-]{10,100}$/.test(s) ? s : null;
};

function readLateFee(body) {
  const l = body || {};
  const out = {};
  if (l.enabled !== undefined) out.enabled = Boolean(l.enabled);
  if (l.graceDays !== undefined) {
    const n = Math.round(Number(l.graceDays));
    if (!Number.isFinite(n) || n < 0 || n > 90) return { error: 'Grace days must be between 0 and 90' };
    out.graceDays = n;
  }
  if (l.mode !== undefined) {
    if (!['flat', 'percent'].includes(l.mode)) return { error: 'Late fee mode must be flat or percent' };
    out.mode = l.mode;
  }
  if (l.amount !== undefined) {
    const n = Number(l.amount);
    if (!Number.isFinite(n) || n < 0) return { error: 'Late fee amount cannot be negative' };
    out.amount = Math.round(n * 100) / 100;
  }
  if (l.maxPerInstallment !== undefined) {
    const n = Number(l.maxPerInstallment);
    if (!Number.isFinite(n) || n < 0) return { error: 'Late fee cap cannot be negative' };
    out.maxPerInstallment = Math.round(n * 100) / 100;
  }
  return { value: out };
}

function readAnnouncement(body) {
  const a = body || {};
  const out = {};
  if (a.enabled !== undefined) out.enabled = Boolean(a.enabled);
  if (a.text !== undefined) out.text = str(a.text, 200);
  if (a.link !== undefined) {
    const link = urlOrPath(a.link, 300);
    if (link === null) return { error: 'Announcement link must be a web address (https://…) or a site path like /courses' };
    out.link = link;
  }
  if (out.enabled && out.text === '') return { error: 'Write the announcement text before turning the bar on' };
  return { value: out };
}

function readSeo(body) {
  const s = body || {};
  const out = {};
  const plain = { title: 90, description: 300, keywords: 1500, ogTitle: 120, ogDescription: 300 };
  for (const [k, max] of Object.entries(plain)) if (s[k] !== undefined) out[k] = str(s[k], max);
  for (const k of ['canonicalUrl', 'ogImage']) {
    if (s[k] === undefined) continue;
    const v = urlOrPath(s[k], k === 'ogImage' ? 500 : 300);
    if (v === null) return { error: (k === 'ogImage' ? 'Share image' : 'Canonical URL') + ' must start with https:// or /' };
    out[k] = v;
  }
  if (s.twitterCard !== undefined) {
    if (!['summary_large_image', 'summary'].includes(s.twitterCard)) return { error: 'Unknown Twitter card type' };
    out.twitterCard = s.twitterCard;
  }
  if (s.googleSiteVerification !== undefined) {
    const t = verificationToken(s.googleSiteVerification);
    if (t === null) return { error: 'Google verification code looks wrong. Paste the code from Search Console (the content="…" part).' };
    out.googleSiteVerification = t;
  }
  if (s.googleAnalyticsId !== undefined) {
    const id = str(s.googleAnalyticsId, 30).toUpperCase();
    if (id && !/^G-[A-Z0-9]{4,20}$/.test(id)) return { error: 'Google Analytics ID must look like G-XXXXXXXXXX' };
    out.googleAnalyticsId = id;
  }
  if (s.robotsIndex !== undefined) out.robotsIndex = Boolean(s.robotsIndex);
  if (s.robotsFollow !== undefined) out.robotsFollow = Boolean(s.robotsFollow);
  return { value: out };
}

export const updateSettings = async (req, res) => {
  try {
    let announcementPatch = null;
    let seoPatch = null;
    let lateFeePatch = null;
    if (req.body.lateFee !== undefined) {
      const r = readLateFee(req.body.lateFee);
      if (r.error) return res.status(400).json({ success: false, message: r.error });
      lateFeePatch = r.value;
    }
    if (req.body.announcement !== undefined) {
      const r = readAnnouncement(req.body.announcement);
      if (r.error) return res.status(400).json({ success: false, message: r.error });
      announcementPatch = r.value;
    }
    if (req.body.seo !== undefined) {
      const r = readSeo(req.body.seo);
      if (r.error) return res.status(400).json({ success: false, message: r.error });
      seoPatch = r.value;
    }

    const { adminPhone, adminEmail, siteTitle, whatsappNotificationEnabled, autoWhatsappRedirect, showMyBatchNav } = req.body;
    
    let settings = await Settings.findOne();
    if (!settings) {
      settings = new Settings({});
    }

    if (adminPhone !== undefined) settings.adminPhone = String(adminPhone).trim();
    if (adminEmail !== undefined) settings.adminEmail = String(adminEmail).trim();
    if (siteTitle !== undefined) settings.siteTitle = String(siteTitle).trim();
    if (whatsappNotificationEnabled !== undefined) settings.whatsappNotificationEnabled = whatsappNotificationEnabled;
    if (autoWhatsappRedirect !== undefined) settings.autoWhatsappRedirect = autoWhatsappRedirect;
    if (showMyBatchNav !== undefined) settings.showMyBatchNav = Boolean(showMyBatchNav);
    if (lateFeePatch) for (const [k, v] of Object.entries(lateFeePatch)) settings.set('lateFee.' + k, v);
    if (announcementPatch) {
      for (const [k, v] of Object.entries(announcementPatch)) settings.set('announcement.' + k, v);
      if (settings.announcement?.enabled && !settings.announcement?.text) {
        return res.status(400).json({ success: false, message: 'Write the announcement text before turning the bar on' });
      }
    }
    if (seoPatch) for (const [k, v] of Object.entries(seoPatch)) settings.set('seo.' + k, v);

    await settings.save();

    // Record immutable audit log: Who (kisne), What (kya), When (kab)
    await recordAuditLog({
      action: 'SETTINGS_UPDATE',
      admin: req.admin,
      targetType: 'Settings',
      targetId: settings._id,
      details: {
        updatedFields: Object.keys(req.body)
      },
      req
    });

    return res.status(200).json({
      success: true,
      message: 'System settings updated successfully in MongoDB Atlas',
      data: settings
    });
  } catch (err) {
    console.error('Error updating settings:', err);
    return res.status(500).json({ success: false, message: 'Server error updating settings' });
  }
};
