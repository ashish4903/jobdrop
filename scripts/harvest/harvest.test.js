// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { RETRY_MS } from '../../api/_lib/feeds.js';
import { MAX_SAVED, harvest, jobFromRole, summary } from './harvest.js';
import { keyOf, makeFetcher } from './site.js';

RETRY_MS.value = 0;
const NOW = new Date('2026-12-13T08:00:00Z');

const leverRole = (n, location = 'Pune, India') => ({
  id: `r${n}`, text: `Role ${n}`, categories: { location, commitment: 'Full-time' },
  hostedUrl: `https://jobs.lever.co/acme/r${n}`, applyUrl: `https://jobs.lever.co/acme/r${n}/apply`,
  createdAt: Date.parse('2026-12-01') + n * 86400000, descriptionPlain: `About role ${n}. React and SQL.`,
});

function fakeDb({ sources, toPublish = [], publishFails = false }) {
  return {
    saves: [],
    published: [],
    sources: vi.fn(async () => sources),
    save: vi.fn(async function save(id, roles, keys, complete, error) {
      this.saves.push({ id, roles, keys, complete, error });
      return roles.length;
    }),
    toPublish: vi.fn(async () => toPublish),
    publish: vi.fn(async function publish(key, row) {
      if (publishFails) throw new Error('bot_publish: That role is not set to publish automatically.');
      this.published.push({ key, row });
      return 'new-id';
    }),
    closeGone: vi.fn(async () => 2),
  };
}

const LEVER = { id: 's1', ats: 'lever', slug: 'acme', company: 'Acme', places: ['india'] };
const BROKEN = { id: 's2', ats: 'greenhouse', slug: 'gone', company: 'GoneCo', places: [] };

describe('harvest', () => {
  it('saves the roles in each company\'s places with every key, and records failures', async () => {
    const db = fakeDb({ sources: [LEVER, BROKEN] });
    for (const k of ['save', 'publish']) db[k] = db[k].bind(db);
    const fetchImpl = vi.fn(async url => (url.includes('api.lever.co')
      ? Response.json([leverRole(1), leverRole(2, 'London, UK'), leverRole(3, 'Mumbai, India')])
      : new Response('{}', { status: 404 })));
    const report = await harvest({ db, fetchImpl, now: NOW });

    const [lever, broken] = db.saves;
    expect(lever).toMatchObject({ id: 's1', complete: true, error: null, keys: ['lever:acme:r1', 'lever:acme:r2', 'lever:acme:r3'] });
    expect(lever.roles.map(r => r.key)).toEqual(['lever:acme:r3', 'lever:acme:r1']); // newest first, London left out
    expect(lever.roles[0]).toMatchObject({ method: 'api', title: 'Role 3', location: 'Mumbai, India' });
    expect(lever.roles[0]).not.toHaveProperty('places');
    expect(broken).toMatchObject({ id: 's2', roles: [], keys: [], complete: false, error: 'No job board found with that company name.' });
    expect(report.companies.map(c => [c.company, c.ok])).toEqual([['Acme', true], ['GoneCo', false]]);
    expect(report.closed).toBe(2);
  });

  it('keeps at most 500 roles per company', async () => {
    const db = fakeDb({ sources: [{ ...LEVER, places: [] }] });
    db.save = db.save.bind(db);
    const many = Array.from({ length: MAX_SAVED + 20 }, (_, i) => leverRole(i));
    await harvest({ db, fetchImpl: async () => Response.json(many), now: NOW });
    expect(db.saves[0].roles).toHaveLength(MAX_SAVED);
    expect(db.saves[0].keys).toHaveLength(MAX_SAVED + 20);
  });

  it('keeps going when a company crashes, and when recording the failure fails too', async () => {
    const db = fakeDb({ sources: [BROKEN, LEVER] });
    db.save = vi.fn(async id => {
      if (id === 's2') throw new Error('db down');
      return 1;
    });
    const fetchImpl = async url => (url.includes('lever') ? Response.json([leverRole(1)]) : Promise.reject(new TypeError('network')));
    const log = vi.fn();
    const report = await harvest({ db, fetchImpl, now: NOW, log });
    expect(report.companies.map(c => c.ok)).toEqual([false, true]);
    expect(report.companies[0].error).toMatch(/Couldn't check the job board/);
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/could not record/));
  });

  it('publishes roles of auto-publish companies through the job form checks', async () => {
    const saved = {
      feed_key: 'lever:acme:r1', source_id: 's1', title: 'Frontend Intern', company: '', location: 'Pune, India', remote: false,
      type: 'Internship', url: 'https://jobs.lever.co/acme/r1', apply_url: 'https://jobs.lever.co/acme/r1/apply',
      description: 'Build things with React.', method: 'api',
    };
    const bad = { ...saved, feed_key: 'lever:acme:r2', title: 'x', apply_url: null, url: 'https://jobs.lever.co/acme/r2' };
    const db = fakeDb({ sources: [LEVER], toPublish: [saved, bad] });
    for (const k of ['save', 'publish']) db[k] = db[k].bind(db);
    const report = await harvest({ db, fetchImpl: async () => Response.json([]), now: NOW });
    expect(db.published).toHaveLength(1);
    expect(db.published[0].key).toBe('lever:acme:r1');
    expect(db.published[0].row).toMatchObject({
      title: 'Frontend Intern', company: 'Acme', location: 'Pune, India', job_type: 'internship',
      apply_url: 'https://jobs.lever.co/acme/r1/apply', status: 'published',
    });
    expect(report.skipped).toEqual([{ title: 'x', company: 'Acme', why: expect.stringMatching(/title/i) }]);
  });

  it('reads careers sites: roles in your places are saved, the other pages remembered', async () => {
    const SITE = { id: 's3', ats: 'site', slug: 'careers.acme.com', url: 'https://careers.acme.com/', company: 'Acme', places: ['india'], known: {} };
    const k = id => keyOf('careers.acme.com', `https://careers.acme.com/jobs/${id}`);
    const SITE_KNOWN = { ...SITE, known: { [k(104)]: '' } };
    const page = (title, city) => `<html><head><script type="application/ld+json">${JSON.stringify({
      '@type': 'JobPosting', title, datePosted: '2026-12-02', description: 'Build things.',
      jobLocation: { address: { addressLocality: city, addressCountry: city === 'London' ? 'UK' : 'India' } },
    })}</script></head><body></body></html>`;
    const pages = {
      '/': ['101', '102', '103', '104'].map(id => `<a href="/jobs/${id}">Job</a>`).join(''),
      '/jobs/101': page('Analyst', 'Pune'), '/jobs/102': page('Designer', 'London'), '/jobs/103': '<html><h1>Our offices</h1></html>',
    };
    const fetchImpl = async url => {
      const body = pages[new URL(url).pathname];
      return new Response(body ?? '', { status: body === undefined ? 404 : 200, headers: { 'content-type': 'text/html' } });
    };
    const db = fakeDb({ sources: [SITE_KNOWN] });
    db.save = db.save.bind(db);
    db.siteSeen = vi.fn(async () => {});
    const report = await harvest({ db, now: NOW, site: { fetcher: makeFetcher({ fetchImpl, gapMs: 0 }), renderer: null } });

    const [saved] = db.saves;
    expect(saved.roles.map(r => [r.title, r.method, r.location])).toEqual([['Analyst', 'jsonld', 'Pune, India']]);
    expect(saved.roles[0]).not.toHaveProperty('places');
    expect(saved.keys.sort()).toEqual([k(101), k(102), k(103), k(104)].sort());
    expect(saved.complete).toBe(true);
    // London (outside your places), the offices page (not a job) and the page known before.
    expect(db.siteSeen).toHaveBeenCalledWith('s3', expect.arrayContaining([k(102), k(103), k(104)]));
    expect(db.siteSeen.mock.calls[0][1]).toHaveLength(3);
    expect(report.companies[0]).toMatchObject({ site: true, ok: true, saved: 1, total: 4 });
    expect(summary(report)).toMatch(/1 new in your places · 4 job pages on the site · read 3 \(2 with job data, 0 by page rules\)/);
  });

  it('passes the AI reader to careers sites and reports what it read', async () => {
    const SITE = { id: 's3', ats: 'site', slug: 'careers.acme.com', url: 'https://careers.acme.com/', company: 'Acme', places: ['pune'], known: {} };
    const fetchImpl = async () => new Response('<main><p>Openings: Store Manager, Pune.</p></main>', { status: 200, headers: { 'content-type': 'text/html' } });
    const ai = {
      configured: true,
      available: true,
      usage: { calls: 1, max: 150, used: { Gemini: 1 }, out: [], unreadable: 0, capped: false },
      json: vi.fn(async () => ({ jobs: [], inline: [{ title: 'Store Manager', location: 'Pune' }] })),
    };
    const db = fakeDb({ sources: [SITE] });
    db.save = db.save.bind(db);
    db.siteSeen = vi.fn(async () => {});
    const report = await harvest({ db, now: NOW, ai, site: { fetcher: makeFetcher({ fetchImpl, gapMs: 0 }), renderer: null } });
    expect(db.saves[0].roles.map(r => [r.title, r.method, r.location])).toEqual([['Store Manager', 'ai', 'Pune']]);
    const text = summary(report);
    expect(text).toContain('1 listed on the page itself (found by AI)');
    expect(text).toContain('AI requests: 1 (Gemini 1)');
  });

  it('records why a careers site could not be read', async () => {
    const SITE = { id: 's3', ats: 'site', slug: 'careers.acme.com', url: 'https://careers.acme.com/', company: 'Acme', places: [], known: {} };
    const db = fakeDb({ sources: [SITE] });
    db.save = db.save.bind(db);
    db.siteSeen = vi.fn();
    const fetchImpl = async () => new Response('', { status: 403 });
    await harvest({ db, now: NOW, site: { fetcher: makeFetcher({ fetchImpl, gapMs: 0 }), renderer: null } });
    expect(db.saves[0]).toMatchObject({ roles: [], complete: false, error: 'This site blocks automated visits.' });
    expect(db.siteSeen).not.toHaveBeenCalled();
  });

  it('leaves a role for review when publishing is refused', async () => {
    const role = { feed_key: 'lever:acme:r1', source_id: 's1', title: 'Analyst', location: 'Pune', url: 'https://jobs.lever.co/acme/r1' };
    const db = fakeDb({ sources: [LEVER], toPublish: [role], publishFails: true });
    db.save = db.save.bind(db);
    const report = await harvest({ db, fetchImpl: async () => Response.json([]), now: NOW });
    expect(report.published).toEqual([]);
    expect(report.skipped[0].why).toMatch(/not set to publish/);
  });
});

describe('jobFromRole', () => {
  it('trims long titles and locations to what the job form allows', () => {
    const { row } = jobFromRole({ title: 'T'.repeat(200), location: 'L'.repeat(200), url: 'https://jobs.lever.co/acme/1' }, 'Acme', NOW);
    expect(row.title).toHaveLength(140);
    expect(row.location).toHaveLength(120);
    expect(row.company).toBe('Acme');
  });
});

describe('summary', () => {
  it('lists each company and what was published, skipped and closed', () => {
    const text = summary({
      companies: [
        { company: 'Acme | Inc', ok: true, total: 40, saved: 5, complete: true },
        { company: 'Big', ok: true, total: 900, saved: 50, complete: false },
        { company: 'GoneCo', ok: false, error: 'The job board answered 503.' },
      ],
      published: [{ title: 'Analyst', company: 'Acme' }],
      skipped: [{ title: 'x', company: 'Acme', why: 'Add the job title.' }],
      closed: 1,
    });
    expect(text).toContain('| Acme / Inc | 5 in your places of 40 on the board |');
    expect(text).toContain('(partial list)');
    expect(text).toContain('| GoneCo | Failed: The job board answered 503. |');
    expect(text).toContain('Published automatically: 1');
    expect(text).toContain('Left for review: 1');
    expect(text).toContain('Closed (taken down by the company): 1');
    expect(summary({ companies: [], published: [], skipped: [], closed: 0 })).toContain('No companies are followed');
  });
});
