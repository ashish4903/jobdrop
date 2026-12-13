// /api/jobs: the open job list for visitors, without descriptions.
// Vercel's edge cache keeps it for 2 minutes (and serves the old copy for up to 10 more
// while it refreshes), so Supabase answers about once every 2 minutes, not once per visit.
import { todayUtc } from './_lib/seo.js';
import { listOpenJobs } from './_lib/supabase.js';

export const CACHE = 'public, max-age=0, s-maxage=120, stale-while-revalidate=600';

export async function handler(request, { fetchImpl = fetch, env = process.env, now = new Date() } = {}) {
  try {
    const jobs = await listOpenJobs(todayUtc(now), { fetchImpl, cfg: { url: env.VITE_SUPABASE_URL, key: env.VITE_SUPABASE_ANON_KEY } });
    return new Response(JSON.stringify(jobs), {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': CACHE },
    });
  } catch {
    return new Response(JSON.stringify({ error: 'unavailable' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
}

export function GET(request) {
  return handler(request);
}
