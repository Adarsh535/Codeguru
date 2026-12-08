/**
 * Server-side read of the public site settings (announcement bar, site-wide SEO)
 * saved from the admin panel. Cached for 1 hour; any failure returns {} so the
 * website always falls back to the defaults written in app/layout.jsx.
 */
const SETTINGS_BASE =
  process.env.SITE_SETTINGS_API_BASE ||
  (process.env.NODE_ENV === 'development'
    ? 'http://localhost:5000/api'
    : process.env.NEXT_PUBLIC_API_BASE_URL || 'https://369.codegurru.in/api');

export async function getSiteSettings() {
  try {
    const res = await fetch(`${SETTINGS_BASE}/settings`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return {};
    const json = await res.json();
    return json && json.success && json.data ? json.data : {};
  } catch {
    return {};
  }
}

const clean = (v) => (typeof v === 'string' ? v.trim() : '');

/** Lays saved SEO values over the default metadata; empty values keep the default. */
// Only objects the page already has, or that we fill, are written: an empty object on a
// page would wipe the layout's value for that key in Next.js metadata merging.
export function applySeo(base, seo) {
  if (!seo || typeof seo !== 'object') return base;
  const m = { ...base };
  for (const k of ['openGraph', 'twitter', 'alternates', 'verification']) if (base[k]) m[k] = { ...base[k] };
  const ensure = (k) => { if (!m[k]) m[k] = {}; return m[k]; };

  const title = clean(seo.title);
  const description = clean(seo.description);
  const keywords = clean(seo.keywords);
  const canonical = clean(seo.canonicalUrl);
  const ogTitle = clean(seo.ogTitle);
  const ogDescription = clean(seo.ogDescription);
  const ogImage = clean(seo.ogImage);
  const gsv = clean(seo.googleSiteVerification);

  // The home page uses an absolute title (no "| CodeGurru" suffix); the layout uses default + template
  if (title) m.title = base.title && base.title.absolute ? { absolute: title } : { ...(base.title || {}), default: title };
  if (description) m.description = description;
  if (keywords) m.keywords = keywords.split(',').map((k) => k.trim()).filter(Boolean);
  if (canonical) { ensure('alternates').canonical = canonical; ensure('openGraph').url = canonical; }
  if (ogTitle || title) { ensure('openGraph').title = ogTitle || title; ensure('twitter').title = ogTitle || title; }
  if (ogDescription || description) { ensure('openGraph').description = ogDescription || description; ensure('twitter').description = ogDescription || description; }
  if (ogImage) { ensure('openGraph').images = [{ url: ogImage, alt: ogTitle || title || 'CodeGurru' }]; ensure('twitter').images = [ogImage]; }
  if (m.twitter && (seo.twitterCard === 'summary' || seo.twitterCard === 'summary_large_image')) m.twitter.card = seo.twitterCard;
  if (gsv) ensure('verification').google = gsv;

  if (seo.robotsIndex === false || seo.robotsFollow === false) {
    const index = seo.robotsIndex !== false;
    const follow = seo.robotsFollow !== false;
    m.robots = { ...base.robots, index, follow, googleBot: { ...(base.robots?.googleBot || {}), index, follow } };
  }
  return m;
}

/** GA4 measurement ID if it is well formed, else '' (never put raw input into a script). */
export function analyticsId(seo) {
  const id = clean(seo?.googleAnalyticsId).toUpperCase();
  return /^G-[A-Z0-9]{4,20}$/.test(id) ? id : '';
}

/** Announcement bar data if it should show, else null. */
export function announcementOf(settings) {
  const a = settings?.announcement;
  if (!a || !a.enabled || !clean(a.text)) return null;
  const link = clean(a.link);
  const safeLink = link && (/^https?:\/\//i.test(link) || (link.startsWith('/') && !link.startsWith('//'))) ? link : '';
  return { text: clean(a.text).slice(0, 200), link: safeLink };
}
