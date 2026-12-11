// /sitemap.xml: the home page, About and every open job, for search engines.
import { siteUrlFrom, sitemap, todayUtc } from './_lib/seo.js';
import { openJobs } from './_lib/supabase.js';

export async function handler(request, { fetchImpl = fetch, env = process.env, now = new Date() } = {}) {
  const siteUrl = siteUrlFrom(request, env);
  try {
    const jobs = await openJobs(todayUtc(now), { fetchImpl, cfg: { url: env.VITE_SUPABASE_URL, key: env.VITE_SUPABASE_ANON_KEY } });
    return new Response(sitemap(siteUrl, jobs), {
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=900' },
    });
  } catch {
    return new Response('Sitemap unavailable', { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '600' } });
  }
}

export function GET(request) {
  return handler(request);
}
