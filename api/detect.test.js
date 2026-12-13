// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { CACHE, handler } from './detect.js';
import { MAX_BYTES, checkPageUrl, detectBoards, isPrivateAddress } from './_lib/detect.js';

const PUBLIC = async () => [{ address: '93.184.216.34', family: 4 }];
const html = (body, status = 200, headers = {}) => new Response(body, {
  status,
  headers: { 'Content-Type': 'text/html; charset=utf-8', ...headers },
});
const redirect = location => new Response(null, { status: 302, headers: { Location: location } });
const call = (url, options) => handler(new Request(`https://jobdrop.example/api/detect?url=${encodeURIComponent(url)}`), options);

describe('/api/detect', () => {
  it('finds the board behind a careers page and caches the answer', async () => {
    const fetchImpl = vi.fn(async () => html('<iframe src="https://jobs.lever.co/acme?embed=1"></iframe>'));
    const res = await call('acme-corp.com/careers', { fetchImpl, lookupImpl: PUBLIC });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe(CACHE);
    expect(await res.json()).toEqual({ boards: [{ ats: 'lever', slug: 'acme' }], system: '' });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://acme-corp.com/careers');
    expect(init.redirect).toBe('manual');
  });

  it('answers board links straight away, without opening anything', async () => {
    const fetchImpl = vi.fn();
    const res = await call('https://boards.greenhouse.io/acme', { fetchImpl, lookupImpl: PUBLIC });
    expect(await res.json()).toEqual({ boards: [{ ats: 'greenhouse', slug: 'acme' }], system: '' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('follows redirects, checking each one, and stops at a board', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(redirect('/jobs'))
      .mockResolvedValueOnce(redirect('https://jobs.ashbyhq.com/acme'));
    const res = await call('https://acme-corp.com/careers', { fetchImpl, lookupImpl: PUBLIC });
    expect(await res.json()).toEqual({ boards: [{ ats: 'ashby', slug: 'acme' }], system: '' });
    expect(fetchImpl.mock.calls.map(c => c[0])).toEqual(['https://acme-corp.com/careers', 'https://acme-corp.com/jobs']);
  });

  it('finds a Workday board behind a careers page, and reads Workday links directly', async () => {
    const page = await call('https://acme-corp.com/careers', {
      fetchImpl: async () => html('<a href="https://acme.wd3.myworkdayjobs.com/en-US/External">See jobs</a>'),
      lookupImpl: PUBLIC,
    });
    expect(await page.json()).toEqual({ boards: [{ ats: 'workday', slug: 'acme.wd3.External' }], system: '' });
    const fetchImpl = vi.fn();
    const link = await call('https://acme.wd3.myworkdayjobs.com/External', { fetchImpl, lookupImpl: PUBLIC });
    expect(await link.json()).toEqual({ boards: [{ ats: 'workday', slug: 'acme.wd3.External' }], system: '' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('names an unsupported hiring system', async () => {
    const page = await call('https://acme-corp.com/careers', {
      fetchImpl: async () => html('<a href="https://careers-acme.icims.com/jobs">See jobs</a>'),
      lookupImpl: PUBLIC,
    });
    expect(await page.json()).toEqual({ boards: [], system: 'iCIMS' });
    const fetchImpl = vi.fn();
    const link = await call('https://acme.taleo.net/careersection/2/jobsearch.ftl', { fetchImpl, lookupImpl: PUBLIC });
    expect(await link.json()).toEqual({ boards: [], system: 'Taleo' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('says so when a page has no board', async () => {
    const res = await call('https://acme-corp.com/careers', { fetchImpl: async () => html('<h1>Careers</h1>'), lookupImpl: PUBLIC });
    expect(await res.json()).toEqual({ boards: [], system: '' });
  });

  it('refuses links that are not public https pages, without opening them', async () => {
    const fetchImpl = vi.fn();
    for (const link of [
      '', 'http://acme-corp.com/careers', 'https://127.0.0.1/', 'https://127.1/', 'https://0x7f.1/', 'https://[::1]/',
      'https://localhost/', 'https://admin.internal/', 'https://router.local/', 'https://acme-corp.com:8443/',
      'https://user:pw@acme-corp.com/', 'file:///etc/passwd', 'javascript:alert(1)',
    ]) {
      const res = await call(link, { fetchImpl, lookupImpl: PUBLIC });
      expect(res.status, link).toBe(400);
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('refuses names that point at private addresses, before and after a redirect', async () => {
    const fetchImpl = vi.fn(async () => redirect('https://sneaky-site.com/'));
    const lookupImpl = async host => [{ address: host === 'sneaky-site.com' ? '169.254.169.254' : '93.184.216.34' }];
    const direct = await call('https://sneaky-site.com/', { fetchImpl, lookupImpl });
    expect(direct.status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
    const hop = await call('https://acme-corp.com/careers', { fetchImpl, lookupImpl });
    expect(hop.status).toBe(400);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('refuses redirects to unsafe links and too many redirects', async () => {
    const toLocal = await call('https://acme-corp.com/', { fetchImpl: async () => redirect('http://127.0.0.1/admin'), lookupImpl: PUBLIC });
    expect(toLocal.status).toBe(400);
    const loop = vi.fn(async () => redirect('/again'));
    const tooMany = await call('https://acme-corp.com/', { fetchImpl: loop, lookupImpl: PUBLIC });
    expect(tooMany.status).toBe(502);
    expect(loop).toHaveBeenCalledTimes(4);
  });

  it('reads only web pages, and at most 2 MB of one', async () => {
    const pdf = await call('https://acme-corp.com/jobs.pdf', {
      fetchImpl: async () => new Response('%PDF', { headers: { 'Content-Type': 'application/pdf' } }),
      lookupImpl: PUBLIC,
    });
    expect(pdf.status).toBe(422);
    const big = 'x'.repeat(MAX_BYTES) + '<a href="https://jobs.lever.co/late">late</a>';
    const res = await call('https://acme-corp.com/careers', { fetchImpl: async () => html(big), lookupImpl: PUBLIC });
    expect(await res.json()).toEqual({ boards: [], system: '' });
  });

  it('gives friendly errors for missing, blocked, slow and unreachable pages', async () => {
    const at = async (fetchImpl, lookupImpl = PUBLIC) => {
      const res = await call('https://acme-corp.com/careers', { fetchImpl, lookupImpl });
      return [res.status, (await res.json()).error, res.headers.get('cache-control')];
    };
    expect(await at(async () => html('nope', 404))).toEqual([404, 'That page was not found.', 'no-store']);
    expect(await at(async () => html('no', 403))).toEqual([502, "That site doesn't let tools read its page.", 'no-store']);
    expect(await at(async () => html('oops', 500))).toEqual([502, 'The page answered 500.', 'no-store']);
    expect(await at(async () => { throw new DOMException('slow', 'TimeoutError'); })).toEqual([504, 'The page took too long to answer.', 'no-store']);
    expect(await at(async () => { throw new TypeError('fetch failed'); })).toEqual([502, "Couldn't open that page.", 'no-store']);
    expect(await at(vi.fn(), async () => { throw new Error('ENOTFOUND'); })).toEqual([502, "Couldn't find that website.", 'no-store']);
  });
});

describe('address checks', () => {
  it('knows private and public addresses', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1']) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ['93.184.216.34', '8.8.8.8', '2606:4700::1111']) expect(isPrivateAddress(ip), ip).toBe(false);
  });

  it('adds https to bare links', () => {
    expect(checkPageUrl('acme-corp.com/careers#top').href).toBe('https://acme-corp.com/careers');
  });
});

it('detectBoards works without a fetch to the board itself', async () => {
  expect(await detectBoards('https://app.careerpuck.com/job-board/acme')).toEqual({ boards: [{ ats: 'careerpuck', slug: 'acme' }], system: '' });
});
