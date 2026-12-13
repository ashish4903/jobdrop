// @vitest-environment node
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { handler } from './feeds.js';
import { RETRY_MS, WD_PAUSE_MS, fetchFeed, workdayParts, workdayPosted, workdayRole } from './_lib/feeds.js';

beforeAll(() => {
  WD_PAUSE_MS.value = 0;
  RETRY_MS.value = 0;
});

const NOW = new Date('2026-12-13T10:00:00Z');
const SLUG = 'acme.wd5.External';

const listing = (n, extra = {}) => ({
  title: `Role ${n}`,
  externalPath: `/job/Pune-India/Role-${n}_JR${n}`,
  locationsText: 'Pune, India',
  postedOn: 'Posted 2 Days Ago',
  bulletFields: [`JR${n}`],
  ...extra,
});
const details = (n, extra = {}) => ({
  jobPostingInfo: {
    title: `Role ${n}`,
    jobDescription: '<p><b>About</b></p><ul><li>Build things</li></ul>',
    location: 'Pune, India',
    additionalLocations: ['Mumbai, India'],
    timeType: 'Full time',
    startDate: '2026-12-10',
    jobReqId: `JR${n}`,
    country: { descriptor: 'India' },
    ...extra,
  },
  hiringOrganization: { name: 'Acme Private Limited' },
});

// A fake Workday site: `total` roles, listed 20 at a time, with details for each.
function workday(total, { failPage = -1, detailStatus = 200, challenge = false } = {}) {
  return vi.fn(async (url, init) => {
    const u = new URL(url);
    expect(u.origin).toBe('https://acme.wd5.myworkdayjobs.com');
    expect(init.redirect).toBe('error');
    if (u.pathname.endsWith('/jobs')) {
      expect(init.method).toBe('POST');
      const { offset, limit } = JSON.parse(init.body);
      expect(limit).toBe(20);
      if (offset / 20 === failPage) return new Response('busy', { status: 500 });
      const rows = Array.from({ length: Math.max(Math.min(20, total - offset), 0) }, (_, i) => listing(offset + i + 1));
      return Response.json({ total: offset === 0 ? total : 0, jobPostings: rows });
    }
    if (challenge) return new Response('<html>', { status: 403, headers: { 'cf-mitigated': 'challenge' } });
    if (detailStatus !== 200) return new Response('no', { status: detailStatus });
    const n = Number(/_JR(\d+)$/.exec(u.pathname)[1]);
    return Response.json(details(n));
  });
}

describe('Workday helpers', () => {
  it('reads the slug parts', () => {
    expect(workdayParts('acme.wd5.External')).toEqual({ tenant: 'acme', wd: 'wd5', site: 'External' });
    expect(workdayParts('Big-Co.WD103.Careers_IN')).toEqual({ tenant: 'big-co', wd: 'wd103', site: 'Careers_IN' });
    for (const bad of ['acme', 'acme.wd5', 'acme.x5.External', 'acme.wd5.Ext/ernal', 'acme.wd5.External.more', '.wd5.External']) {
      expect(workdayParts(bad), bad).toBeNull();
    }
  });

  it("turns Workday's posted text into a date", () => {
    expect(workdayPosted('Posted Today', NOW)).toBe('2026-12-13');
    expect(workdayPosted('Posted Yesterday', NOW)).toBe('2026-12-12');
    expect(workdayPosted('Posted 3 Days Ago', NOW)).toBe('2026-12-10');
    expect(workdayPosted('Posted 30+ Days Ago', NOW)).toBe('2026-11-13');
    expect(workdayPosted('', NOW)).toBe('');
  });

  it('builds a role from a listing, and fuller from its details', () => {
    const quick = workdayRole(SLUG, listing(7), null, NOW);
    expect(quick).toMatchObject({
      key: 'workday:acme.wd5.External:JR7',
      title: 'Role 7',
      location: 'Pune, India',
      url: 'https://acme.wd5.myworkdayjobs.com/External/job/Pune-India/Role-7_JR7',
      apply_url: 'https://acme.wd5.myworkdayjobs.com/External/job/Pune-India/Role-7_JR7/apply',
      posted: '2026-12-11',
      description: '',
    });
    const full = workdayRole(SLUG, listing(7), details(7).jobPostingInfo, NOW);
    expect(full).toMatchObject({ key: quick.key, location: 'Pune, India · Mumbai, India', type: 'Full time', posted: '2026-12-10' });
    expect(full.description).toMatch(/^About\n+• Build things$/);
    expect(full.places).toContain('india');
  });

  it('drops listings without a usable path or title', () => {
    expect(workdayRole(SLUG, { title: 'x' }, null, NOW)).toBeNull();
    expect(workdayRole(SLUG, listing(1, { externalPath: 'https://evil.example/job' }), null, NOW)).toBeNull();
    expect(workdayRole(SLUG, listing(1, { title: '' }), null, NOW)).toBeNull();
    expect(workdayRole('not-a-slug', listing(1), null, NOW)).toBeNull();
  });
});

describe('fetching a Workday board', () => {
  it('pages through every listing and loads details for roles in the places', async () => {
    const fetchImpl = workday(45);
    const { roles, complete } = await fetchFeed('workday', SLUG, { fetchImpl, places: ['pune'], now: NOW, details: 5 });
    expect(complete).toBe(true);
    expect(roles).toHaveLength(45);
    expect(new Set(roles.map(r => r.key)).size).toBe(45);
    const listCalls = fetchImpl.mock.calls.filter(([url]) => url.endsWith('/jobs'));
    expect(listCalls).toHaveLength(3);
    expect(fetchImpl.mock.calls.length - listCalls.length).toBe(5); // details capped
    expect(roles.filter(r => r.description)).toHaveLength(5);
  });

  it('asks for details only for roles that may be in the places', async () => {
    const fetchImpl = workday(3);
    await fetchFeed('workday', SLUG, { fetchImpl, places: ['bengaluru'], now: NOW });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('says the list is incomplete when a page fails', async () => {
    const { roles, complete } = await fetchFeed('workday', SLUG, { fetchImpl: workday(45, { failPage: 1 }), now: NOW, details: 0 });
    expect(complete).toBe(false);
    expect(roles).toHaveLength(20);
  });

  it('keeps roles without details when details fail', async () => {
    const { roles, complete } = await fetchFeed('workday', SLUG, { fetchImpl: workday(2, { detailStatus: 500 }), places: ['pune'], now: NOW });
    expect(complete).toBe(true);
    expect(roles.map(r => r.description)).toEqual(['', '']);
  });

  it('stops at a bot check instead of retrying', async () => {
    const fetchImpl = workday(25, { challenge: true });
    const { roles } = await fetchFeed('workday', SLUG, { fetchImpl, places: ['pune'], now: NOW });
    expect(roles).toHaveLength(25);
    expect(fetchImpl.mock.calls.filter(([url]) => !url.endsWith('/jobs'))).toHaveLength(1);
  });

  it('retries once when the board is busy', async () => {
    let calls = 0;
    const fetchImpl = vi.fn(async () => {
      calls += 1;
      return calls === 1 ? new Response('slow down', { status: 429 }) : Response.json({ total: 1, jobPostings: [listing(1)] });
    });
    const { roles } = await fetchFeed('workday', SLUG, { fetchImpl, now: NOW, details: 0 });
    expect(roles).toHaveLength(1);
    expect(calls).toBe(2);
  });

  it('stops early when out of time', async () => {
    const fetchImpl = workday(100);
    const { complete } = await fetchFeed('workday', SLUG, { fetchImpl, now: NOW, details: 0, budgetMs: 0 });
    expect(complete).toBe(false);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('answers through /api/feeds with the roles in the places', async () => {
    const res = await handler(new Request(`https://x/api/feeds?ats=workday&slug=${SLUG}&places=pune`), { fetchImpl: workday(3) });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ total: 3, complete: true });
    expect(body.roles).toHaveLength(3);
    expect(body.roles[0].description).toContain('Build things');
  });

  it('refuses slugs that are not a Workday site, without calling anyone', async () => {
    const fetchImpl = vi.fn();
    for (const slug of ['acme', 'acme.wd5', 'evil.com.wd5.x']) {
      await expect(fetchFeed('workday', slug, { fetchImpl })).rejects.toThrow();
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
