// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { JOBS } from '../test/jobs.fixture.js';
import { handler } from './job.js';
import { handler as sitemapHandler } from './sitemap.js';

const INDEX = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const env = { VITE_SUPABASE_URL: 'https://proj.supabase.co', VITE_SUPABASE_ANON_KEY: 'sb_publishable_test' };
const now = new Date('2026-12-11T12:00:00Z');
const ID = JOBS[0].id;

function backend({ rows = [JOBS[0]], dbStatus = 200 } = {}) {
  return vi.fn(async url => {
    if (url.endsWith('/index.html')) return new Response(INDEX, { status: 200 });
    if (url.includes('/rest/v1/jobs')) {
      return dbStatus === 200 ? Response.json(rows) : new Response('x', { status: dbStatus });
    }
    throw new Error(`unexpected ${url}`);
  });
}

const call = (fetchImpl, id = ID, at = now) =>
  handler(new Request(`https://jobdrop.example/api/job?id=${id}`), { fetchImpl, env, now: at });

describe('/job/<id> page', () => {
  it('serves the app with the job in the preview tags and JobPosting data', async () => {
    const fetchImpl = backend();
    const res = await call(fetchImpl);
    const body = await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('s-maxage=300');
    expect(body).toContain('<meta property="og:title" content="Frontend Developer at Example Tech · JobDrop">');
    expect(body).toContain(`<meta property="og:url" content="https://jobdrop.example/job/${ID}">`);
    expect(body).toContain('<meta property="og:image" content="https://jobdrop.example/og-image.png">');
    expect(body).toContain('"@type":"JobPosting"');
    expect(body).toContain('<div id="root"></div>');
    const dbUrl = fetchImpl.mock.calls.find(([u]) => u.includes('/rest/v1/'))[0];
    expect(dbUrl).toContain(`id=eq.${ID}`);
    expect(fetchImpl.mock.calls.find(([u]) => u.includes('/rest/v1/'))[1].headers.apikey).toBe('sb_publishable_test');
  });

  it('returns 404 and noindex for closed, expired or missing jobs', async () => {
    for (const rows of [[{ ...JOBS[0], status: 'closed' }], [{ ...JOBS[0], expires_on: '2026-12-10' }], []]) {
      const res = await call(backend({ rows }));
      const body = await res.text();
      expect(res.status).toBe(404);
      expect(body).toContain('<meta name="robots" content="noindex">');
      expect(body).not.toContain('JobPosting');
      expect(body).toContain('<div id="root"></div>'); // the app still shows its own message
    }
  });

  it('rejects ids that are not UUIDs without asking the database', async () => {
    const fetchImpl = backend();
    const res = await call(fetchImpl, "1' or 1=1");
    expect(res.status).toBe(404);
    expect(fetchImpl.mock.calls.some(([u]) => u.includes('/rest/v1/'))).toBe(false);
  });

  it('still serves the app (uncached) when the database is down', async () => {
    const res = await call(backend({ dbStatus: 503 }));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.text()).toContain('<div id="root"></div>');
  });
});

describe('/sitemap.xml', () => {
  it('lists open jobs, or answers 503 if the database is down', async () => {
    const ok = await sitemapHandler(new Request('https://jobdrop.example/api/sitemap'), { fetchImpl: backend({ rows: [{ id: 'abc', created_at: '2026-12-10' }] }), env, now });
    expect(ok.status).toBe(200);
    expect(await ok.text()).toContain('https://jobdrop.example/job/abc');
    const down = await sitemapHandler(new Request('https://jobdrop.example/api/sitemap'), { fetchImpl: backend({ dbStatus: 500 }), env, now });
    expect(down.status).toBe(503);
  });
});
