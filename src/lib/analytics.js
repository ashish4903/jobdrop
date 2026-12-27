// Visitor counts through Vercel Web Analytics and Speed Insights (free on the Hobby plan, no
// cookies, no personal data; both load from this site's own /_vercel/ path). Before anything is
// sent, cleanUrl() drops the admin pages and keeps only the list filters and campaign tags of the
// address, so shared text, search words and anything else in a link never leave the browser.
import { FILTER_KEYS } from './jobs.js';

const KEEP = new Set([...FILTER_KEYS.filter(k => k !== 'q'), 'utm_source', 'utm_medium', 'utm_campaign']);

/** The address to report for a page view, or null to send nothing. */
export function cleanUrl(href) {
  let url;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (path === '/admin' || path.startsWith('/admin/')) return null;
  for (const key of [...url.searchParams.keys()]) if (!KEEP.has(key)) url.searchParams.delete(key);
  url.hash = '';
  return url.toString();
}

/** beforeSend for <Analytics /> and <SpeedInsights />. */
export function beforeSend(event) {
  const url = cleanUrl(event?.url);
  return url ? { ...event, url } : null;
}
