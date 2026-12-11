// Vercel function behind /job/<id>: serves the app with the job's own title,
// description and preview image in the HTML, so a shared link shows a proper
// card in WhatsApp, and Google can read the job (JobPosting). The page itself
// is still the normal app. Closed or expired jobs get a 404 and noindex.
import { UUID, homeHead, isOpen, jobMeta, jobPosting, renderHead, siteUrlFrom, todayUtc } from './_lib/seo.js';
import { getJob } from './_lib/supabase.js';

let template = null; // the built index.html, kept while the function stays warm

async function loadTemplate(siteUrl, fetchImpl) {
  if (template) return template;
  const res = await fetchImpl(`${siteUrl}/index.html`);
  if (!res.ok) throw new Error(`index_${res.status}`);
  template = await res.text();
  return template;
}

const html = (body, status, cache) => new Response(body, {
  status,
  headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cache },
});

export async function handler(request, { fetchImpl = fetch, env = process.env, now = new Date() } = {}) {
  const siteUrl = siteUrlFrom(request, env);
  const u = new URL(request.url);
  // From the rewrite (/job/<id> -> /api/job?id=<id>), or the path itself as a fallback.
  const id = (u.searchParams.get('id') || u.pathname.split('/').pop() || '').toLowerCase();
  let page;
  try {
    page = await loadTemplate(siteUrl, fetchImpl);
  } catch {
    // Without the app shell there's nothing useful to serve; send people to the home page.
    return new Response(null, { status: 302, headers: { Location: '/', 'Cache-Control': 'no-store' } });
  }
  const home = homeHead(siteUrl);
  if (!UUID.test(id)) {
    return html(renderHead(page, { ...home, title: 'Page not found · JobDrop', noindex: true }), 404, 'public, max-age=0, s-maxage=3600');
  }
  const url = `${siteUrl}/job/${id}`;
  let job;
  try {
    job = await getJob(id, { fetchImpl, cfg: { url: env.VITE_SUPABASE_URL, key: env.VITE_SUPABASE_ANON_KEY } });
  } catch {
    // Database unreachable: serve the plain app (it shows its own message) and don't cache.
    return html(renderHead(page, { ...home, url }), 200, 'no-store');
  }
  if (!job || !isOpen(job, todayUtc(now))) {
    return html(
      renderHead(page, { ...home, title: 'This job is no longer open · JobDrop', url, noindex: true }),
      404, 'public, max-age=0, s-maxage=300',
    );
  }
  const meta = jobMeta(job);
  const body = renderHead(page, {
    title: `${meta.title} · JobDrop`,
    description: meta.description,
    url,
    image: home.image,
    jsonLd: jobPosting(job, url, { countryCode: env.SITE_COUNTRY }),
  });
  return html(body, 200, 'public, max-age=0, s-maxage=300, stale-while-revalidate=600');
}

export function GET(request) {
  return handler(request);
}
