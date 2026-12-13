// /api/feeds?ats=greenhouse&slug=acme&places=india,pune,remote
// Reads one company's public job board on the server (browsers can't, because of cross-origin rules)
// and answers with the roles in the given places, plus the keys of every role on the board, which
// Admin uses to spot posted jobs the company has taken down. Cached for 30 minutes at the edge.
import { ATS, FeedError, SLUG, cleanPlaces, fetchFeed, inPlaces } from './_lib/feeds.js';

export const CACHE = 'public, max-age=0, s-maxage=1800, stale-while-revalidate=3600';
export const MAX_ROLES = 150;

const json = (body, status, cache) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache },
});

export async function handler(request, { fetchImpl = fetch } = {}) {
  const q = new URL(request.url).searchParams;
  const ats = q.get('ats') || '';
  const slug = q.get('slug') || '';
  const places = cleanPlaces(q.get('places'));
  if (!ATS.includes(ats) || !SLUG.test(slug) || !places) {
    return json({ error: 'Use a known job board, a company name of letters, numbers and dashes, and simple place names.' }, 400, 'no-store');
  }
  try {
    const { roles, complete } = await fetchFeed(ats, slug, { fetchImpl, places });
    const matching = roles
      .filter(r => inPlaces(r, places))
      .sort((a, b) => b.posted.localeCompare(a.posted))
      .slice(0, MAX_ROLES)
      .map(r => {
        const out = { ...r };
        delete out.places; // only used for matching here
        return out;
      });
    return json({
      company: roles.find(r => r.company)?.company || '',
      total: roles.length,
      complete,
      keys: roles.map(r => r.key),
      roles: matching,
    }, 200, CACHE);
  } catch (e) {
    const status = e instanceof FeedError ? e.status : 502;
    const message = e instanceof FeedError ? e.message : "Couldn't reach the job board.";
    return json({ error: message }, status, 'no-store');
  }
}

export function GET(request) {
  return handler(request);
}
