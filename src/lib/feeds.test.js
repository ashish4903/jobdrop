import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkSource, clearRole, detectBoard, formFromRole, loadFeed, parseBoardLink, parsePlaces, peekRole, stashRole, storedFeed, suggestions,
  takenDown, timeAgo,
} from './feeds.js';

const SRC = { id: 's1', ats: 'lever', slug: 'acme', company: 'Acme', places: ['india', 'remote'] };
const role = (id, extra = {}) => ({ key: `lever:acme:${id}`, title: `Role ${id}`, company: '', location: 'Pune', remote: false, url: `https://jobs.lever.co/acme/${id}`, apply_url: `https://jobs.lever.co/acme/${id}/apply`, posted: '2026-12-01', description: '', ...extra });

describe('careers-page links', () => {
  it('knows the four boards', () => {
    expect(parseBoardLink('https://boards.greenhouse.io/acme/jobs/123')).toEqual({ ats: 'greenhouse', slug: 'acme' });
    expect(parseBoardLink('job-boards.greenhouse.io/acme')).toEqual({ ats: 'greenhouse', slug: 'acme' });
    expect(parseBoardLink('https://boards.greenhouse.io/embed/job_board?for=acme')).toEqual({ ats: 'greenhouse', slug: 'acme' });
    expect(parseBoardLink('https://jobs.lever.co/acme?team=x')).toEqual({ ats: 'lever', slug: 'acme' });
    expect(parseBoardLink('https://jobs.ashbyhq.com/acme/1234')).toEqual({ ats: 'ashby', slug: 'acme' });
    expect(parseBoardLink('https://jobs.smartrecruiters.com/Acme1/744000')).toEqual({ ats: 'smartrecruiters', slug: 'Acme1' });
    expect(parseBoardLink('https://app.careerpuck.com/job-board/avalara')).toEqual({ ats: 'careerpuck', slug: 'avalara' });
    expect(parseBoardLink('app.careerpuck.com/job-board/avalara/job/2026-17309?shareable=1')).toEqual({ ats: 'careerpuck', slug: 'avalara' });
  });

  it('refuses other sites and odd names', () => {
    for (const bad of [
      'https://acme.example/careers', 'https://evil.lever.co.example/acme', 'https://jobs.lever.co/', 'https://jobs.lever.co/a%20b', 'not a link', '',
      'https://app.careerpuck.com/avalara', 'https://app.careerpuck.com/job-board/', 'https://app.careerpuck.com.evil.example/job-board/avalara',
      'https://jobs.lever.co/?for=other', // ?for= only counts on Greenhouse
    ]) {
      expect(parseBoardLink(bad)).toBeNull();
    }
  });
});

describe('new sources', () => {
  it('builds the row from a link', () => {
    const { row, errors } = checkSource({ link: 'https://jobs.lever.co/acme', company: ' Acme ', places: 'India, Remote, india' });
    expect(errors).toEqual({});
    expect(row).toEqual({ ats: 'lever', slug: 'acme', company: 'Acme', places: ['india', 'remote'] });
  });

  it('follows a careers page itself, with its host as the name', () => {
    const { row, errors } = checkSource({ link: 'careers.acme.com/open-roles#top', company: 'Acme', places: 'india', site: true });
    expect(errors).toEqual({});
    expect(row).toEqual({ ats: 'site', slug: 'careers.acme.com', url: 'https://careers.acme.com/open-roles', company: 'Acme', places: ['india'] });
    for (const link of ['http://acme.com/careers', 'https://127.0.0.1/jobs', 'https://localhost', `https://${'a'.repeat(61)}.com/`, '']) {
      expect(checkSource({ link, company: 'Acme', places: '', site: true }).errors.link, link).toBeTruthy();
    }
  });

  it('explains what is wrong', () => {
    const { errors } = checkSource({ link: 'https://acme.example', company: '', places: 'pune;x' });
    expect(Object.keys(errors).sort()).toEqual(['company', 'link', 'places']);
    expect(parsePlaces('')).toEqual([]);
  });
});

describe('suggestions and taken-down roles', () => {
  const results = [{ source: SRC, data: { complete: true, keys: ['lever:acme:1', 'lever:acme:2', 'lever:acme:3'], roles: [role(1), role(2, { posted: '2026-12-09' }), role(3)] } }];

  it('hides posted and skipped roles, newest first, with the company name', () => {
    const list = suggestions(results, { postedKeys: ['lever:acme:1'], skipped: ['lever:acme:3'] });
    expect(list.map(r => r.key)).toEqual(['lever:acme:2']);
    expect(list[0].company).toBe('Acme');
    expect(list[0].source).toBe(SRC);
  });

  it("ignores roles that don't belong to the source", () => {
    const odd = [{ source: SRC, data: { roles: [{ ...role(9), key: 'greenhouse:other:9' }] } }];
    expect(suggestions(odd)).toEqual([]);
  });

  it('lists open feed jobs whose role is gone, only from complete feeds', () => {
    const jobs = [
      { id: 'a', feed_key: 'lever:acme:2' },
      { id: 'b', feed_key: 'lever:acme:7' },
      { id: 'c', feed_key: 'greenhouse:other:5' },
      { id: 'd', feed_key: null },
    ];
    expect(takenDown(jobs, results).map(j => j.id)).toEqual(['b']);
    const partial = [{ source: SRC, data: { ...results[0].data, complete: false } }];
    expect(takenDown(jobs, partial)).toEqual([]);
    expect(takenDown(jobs, [])).toEqual([]);
  });
});

describe('the job form from a role', () => {
  it('fills what the board says and guesses the rest', () => {
    const form = formFromRole(role(1, {
      title: 'Data Analyst Intern', company: 'Acme', location: 'Pune, India', remote: true, type: 'PartTime',
      description: 'Freshers welcome. SQL and Excel.',
    }));
    expect(form).toMatchObject({
      title: 'Data Analyst Intern', company: 'Acme', location: 'Pune, India', job_type: 'internship', work_mode: 'remote',
      experience: 'fresher', category: 'data', apply_url: 'https://jobs.lever.co/acme/1/apply', description: 'Freshers welcome. SQL and Excel.',
      source_url: '', status: 'published',
    });
    expect(formFromRole(role(2, { type: 'PartTime' })).job_type).toBe('part-time');
  });
});

describe('passing a role to the form', () => {
  beforeEach(() => sessionStorage.clear());

  it('only gives back the role that was asked for', () => {
    stashRole(role(1));
    expect(peekRole('lever:acme:1')?.title).toBe('Role 1');
    expect(peekRole('lever:acme:2')).toBeNull();
    clearRole();
    expect(peekRole('lever:acme:1')).toBeNull();
    sessionStorage.setItem('jobdrop:feed-role', 'nope');
    expect(peekRole('lever:acme:1')).toBeNull();
  });
});

describe('loadFeed', () => {
  it('asks /api/feeds for the source and its places', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ roles: [], keys: [], total: 0, complete: true }));
    await loadFeed(SRC, { fetchImpl });
    const u = new URL(fetchImpl.mock.calls[0][0], 'https://x');
    expect(u.pathname).toBe('/api/feeds');
    expect(Object.fromEntries(u.searchParams)).toEqual({ ats: 'lever', slug: 'acme', places: 'india,remote' });
  });

  it("passes on the server's message", async () => {
    await expect(loadFeed(SRC, { fetchImpl: async () => Response.json({ error: 'No job board found' }, { status: 404 }) })).rejects.toThrow('No job board found');
    await expect(loadFeed(SRC, { fetchImpl: async () => new Response('<html>', { status: 200 }) })).rejects.toThrow(/answered 200/);
  });
});

describe('detectBoard', () => {
  it('asks /api/detect about the careers page', async () => {
    const answer = { boards: [{ ats: 'lever', slug: 'acme' }], system: '' };
    const fetchImpl = vi.fn(async () => Response.json(answer));
    expect(await detectBoard('  https://acme.com/careers ', { fetchImpl })).toEqual(answer);
    const u = new URL(fetchImpl.mock.calls[0][0], 'https://x');
    expect(u.pathname).toBe('/api/detect');
    expect(u.searchParams.get('url')).toBe('https://acme.com/careers');
  });

  it("passes on the server's message", async () => {
    await expect(detectBoard('x', { fetchImpl: async () => Response.json({ error: 'Use an https:// link.' }, { status: 400 }) })).rejects.toThrow('Use an https:// link.');
    await expect(detectBoard('x', { fetchImpl: async () => new Response('<html>', { status: 200 }) })).rejects.toThrow(/answered 200/);
  });
});

describe('storedFeed', () => {
  const source = { ...SRC, last_run_at: '2026-12-13T01:30:00Z', last_complete: true, last_total: 40 };
  const row = (id, extra = {}) => ({
    feed_key: `lever:acme:${id}`, source_id: 's1', title: `Role ${id}`, company: '', location: 'Pune', remote: false, type: '',
    url: `https://jobs.lever.co/acme/${id}`, apply_url: null, posted: '2026-12-01', method: 'api', missed: 0, ...extra,
  });
  const rows = [row('r1'), row('r2', { missed: 1 }), row('r3', { method: 'ai' }), row('x', { source_id: 's2', feed_key: 'lever:other:x' })];

  it("turns a company's saved roles into the shape of a live feed", () => {
    const data = storedFeed(source, rows);
    expect(data).toMatchObject({ stored: true, total: 40, complete: true });
    expect(data.roles.map(r => r.key)).toEqual(['lever:acme:r1', 'lever:acme:r3']); // r2 missing from the last run
    expect(data.roles[0]).toMatchObject({ apply_url: 'https://jobs.lever.co/acme/r1', description: '', method: 'api' });
    expect(data.roles[1].method).toBe('ai');
  });

  it('works with suggestions and takenDown like a live feed', () => {
    const posted = ['lever:acme:r2', 'lever:acme:old', 'lever:acme:r1'];
    const data = storedFeed(source, rows, posted);
    expect(data.keys).toEqual(['lever:acme:r1', 'lever:acme:r3', 'lever:acme:old']); // never-seen posted job counts as listed
    expect(suggestions([{ source, data }], { postedKeys: posted }).map(r => r.key)).toEqual(['lever:acme:r3']);
    const open = posted.map((feed_key, i) => ({ id: `j${i}`, feed_key }));
    expect(takenDown(open, [{ source, data }]).map(j => j.feed_key)).toEqual(['lever:acme:r2']);
    expect(takenDown(open, [{ source: { ...source, last_complete: false }, data: storedFeed({ ...source, last_complete: false }, rows, posted) }])).toEqual([]);
  });
});

describe('timeAgo', () => {
  const now = new Date('2026-12-13T12:00:00Z');
  it('says how long ago, roughly', () => {
    expect(timeAgo('2026-12-13T11:59:30Z', now)).toBe('just now');
    expect(timeAgo('2026-12-13T11:15:00Z', now)).toBe('45 min ago');
    expect(timeAgo('2026-12-13T01:30:00Z', now)).toBe('11 h ago');
    expect(timeAgo('2026-12-10T12:00:00Z', now)).toBe('3 days ago');
  });
});
