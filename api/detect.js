// /api/detect?url=https://acme.com/careers
// Finds the job board (Greenhouse, Lever, Ashby, SmartRecruiters or CareerPuck) behind a company's
// careers page, for Admin's "Find job board". Answers { boards: [{ ats, slug }], system }, where
// system names an unsupported hiring system such as Workday. Cached for a day at the edge.
import { DetectError, detectBoards } from './_lib/detect.js';

export const CACHE = 'public, max-age=0, s-maxage=86400, stale-while-revalidate=86400';

const json = (body, status, cache) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache },
});

export async function handler(request, options = {}) {
  const url = new URL(request.url).searchParams.get('url') || '';
  try {
    return json(await detectBoards(url, options), 200, CACHE);
  } catch (e) {
    const status = e instanceof DetectError ? e.status : 502;
    const message = e instanceof DetectError ? e.message : "Couldn't open that page.";
    return json({ error: message }, status, 'no-store');
  }
}

export function GET(request) {
  return handler(request);
}
