// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { CACHE, MAX_ROLES, handler } from './feeds.js';
import { RETRY_MS, cleanPlaces, fetchFeed, htmlToText, inPlaces, normalise } from './_lib/feeds.js';

RETRY_MS.value = 0;

// Small samples in the shape each job board's public API answers with.
const GREENHOUSE = {
  jobs: [
    {
      id: 8352145, title: 'Data Analyst', company_name: 'Acme', location: { name: 'Bengaluru' },
      offices: [{ name: 'India' }], absolute_url: 'https://acme.example/jobs?gh_jid=8352145',
      first_published: '2026-12-10T10:00:00-05:00',
      content: '&lt;h2&gt;About us&lt;/h2&gt;&lt;p&gt;We build things &amp;amp; more.&lt;/p&gt;&lt;ul&gt;&lt;li&gt;SQL&lt;/li&gt;&lt;li&gt;Excel&lt;/li&gt;&lt;/ul&gt;',
    },
    { id: 2, title: 'Account Executive', company_name: 'Acme', location: { name: 'San Francisco, CA' }, absolute_url: 'https://acme.example/jobs?gh_jid=2', first_published: '2026-12-01T00:00:00Z', content: '' },
    { id: 3, title: 'Insecure link', company_name: 'Acme', location: { name: 'Pune' }, absolute_url: 'http://acme.example/3' },
  ],
  meta: { total: 3 },
};
const LEVER = [{
  id: 'ad208490-4052-4f91-a57e-433f2d1e484b', text: 'Customer Success Manager',
  categories: { commitment: 'Full-time', location: 'Pune, India', allLocations: ['Pune, India', 'Mumbai, India'] },
  country: 'IN', workplaceType: 'hybrid', createdAt: 1788199939703,
  descriptionPlain: 'Join our team.', lists: [{ text: 'You will:', content: '<li>Talk to customers</li>' }], additionalPlain: '',
  hostedUrl: 'https://jobs.lever.co/acme/ad208490-4052-4f91-a57e-433f2d1e484b',
  applyUrl: 'https://jobs.lever.co/acme/ad208490-4052-4f91-a57e-433f2d1e484b/apply',
}];
const ASHBY = {
  jobs: [
    {
      id: '34413f8d-26bf-4bbc-8ade-eb309a0e2245', title: ' Software Engineer ', location: 'New York, NY',
      secondaryLocations: [{ location: 'Remote (India)' }], isRemote: true, workplaceType: 'Hybrid', isListed: true,
      employmentType: 'FullTime', publishedAt: '2026-04-07T17:12:35.753+00:00',
      jobUrl: 'https://jobs.ashbyhq.com/acme/34413f8d-26bf-4bbc-8ade-eb309a0e2245',
      applyUrl: 'https://jobs.ashbyhq.com/acme/34413f8d-26bf-4bbc-8ade-eb309a0e2245/application',
      descriptionPlain: 'ABOUT ACME\n\n\n\nWe automate finance.',
    },
    { id: 'hidden-1', title: 'Unlisted', location: 'Pune', isListed: false, jobUrl: 'https://jobs.ashbyhq.com/acme/hidden-1' },
  ],
};
const srPage = (ids, total) => ({
  offset: 0, limit: 100, totalFound: total,
  content: ids.map(id => ({
    id: String(id), name: `Role ${id}`, company: { name: 'Acme' }, releasedDate: '2026-12-11T21:34:35.984Z',
    location: { city: 'Mumbai', country: 'in', remote: false, fullLocation: 'Mumbai, Maharashtra, India' },
    typeOfEmployment: { label: 'Full-time' },
  })),
});

const CAREERPUCK = {
  employerProfile: { name: 'Avalara' },
  jobs: [
    {
      permalink: '_AliOCRh', status: 'public', atsSourceId: '2026-17309', title: 'Account Development Representative',
      content: '&lt;h3&gt;What You&amp;apos&semi;ll Do&lt;&sol;h3&gt;&lt;p&gt;Grow pipeline&comma; learn sales&period;&lt;&sol;p&gt;',
      location: 'Pune, India', offices: [{ name: 'Pune, India' }], workType: 'Regular', workplaceType: null,
      salaryDescription: '₹1,642,400 - ₹2,792,000 / year',
      publicUrl: 'https://app.careerpuck.com/job-board/acme/job/2026-17309', applyUrl: 'https://careers-acme.icims.com/jobs/17309/job',
      postedAt: '2026-12-13T17:14:49.395Z',
    },
    { permalink: 'p2', status: 'private', atsSourceId: '2026-1', title: 'Hidden', location: 'Pune, India', publicUrl: 'https://app.careerpuck.com/job-board/acme/job/2026-1' },
    { permalink: 'p3', status: 'public', title: 'Remote tester', location: 'Anywhere', workplaceType: 'Remote', publicUrl: 'https://app.careerpuck.com/job-board/acme/job/p3' },
  ],
};

const call = (query, fetchImpl) => handler(new Request(`https://jobdrop.example/api/feeds?${query}`), { fetchImpl });

describe('normalising each job board', () => {
  it('Greenhouse: unescapes the HTML description and drops non-https links', () => {
    const roles = normalise('greenhouse', 'acme', GREENHOUSE);
    expect(roles).toHaveLength(2);
    expect(roles[0]).toMatchObject({
      key: 'greenhouse:acme:8352145', title: 'Data Analyst', company: 'Acme', location: 'Bengaluru',
      url: 'https://acme.example/jobs?gh_jid=8352145', apply_url: 'https://acme.example/jobs?gh_jid=8352145', posted: '2026-12-10',
    });
    expect(roles[0].description).toBe('About us\nWe build things & more.\n\n• SQL\n• Excel');
    expect(roles[0].places).toContain('india');
  });

  it('Lever: lists, locations, remote and apply link', () => {
    const [r] = normalise('lever', 'acme', LEVER);
    expect(r).toMatchObject({ key: 'lever:acme:ad208490-4052-4f91-a57e-433f2d1e484b', title: 'Customer Success Manager', location: 'Pune, India', type: 'Full-time', remote: false });
    expect(r.apply_url).toMatch(/\/apply$/);
    expect(r.description).toBe('Join our team.\n\nYou will:\n• Talk to customers');
    expect(r.places).toContain('mumbai');
  });

  it('Ashby: skips unlisted roles and tidies plain text', () => {
    const roles = normalise('ashby', 'acme', ASHBY);
    expect(roles.map(r => r.title)).toEqual(['Software Engineer']);
    expect(roles[0]).toMatchObject({ remote: true, posted: '2026-04-07', description: 'ABOUT ACME\n\nWe automate finance.' });
  });

  it('SmartRecruiters: builds the posting link, no description', () => {
    const [r] = normalise('smartrecruiters', 'Acme', srPage([744000166719019], 1));
    expect(r).toMatchObject({ key: 'smartrecruiters:Acme:744000166719019', url: 'https://jobs.smartrecruiters.com/Acme/744000166719019', description: '' });
  });

  it('CareerPuck: public roles only, salary first, HTML5 punctuation names decoded', () => {
    const roles = normalise('careerpuck', 'acme', CAREERPUCK);
    expect(roles.map(r => r.title)).toEqual(['Account Development Representative', 'Remote tester']);
    expect(roles[0]).toMatchObject({
      key: 'careerpuck:acme:2026-17309', company: 'Avalara', location: 'Pune, India', type: 'Regular', remote: false,
      url: 'https://app.careerpuck.com/job-board/acme/job/2026-17309', apply_url: 'https://careers-acme.icims.com/jobs/17309/job', posted: '2026-12-13',
    });
    expect(roles[0].description).toBe("Salary: ₹1,642,400 - ₹2,792,000 / year\n\nWhat You'll Do\nGrow pipeline, learn sales.");
    expect(roles[1]).toMatchObject({ key: 'careerpuck:acme:p3', remote: true, apply_url: 'https://app.careerpuck.com/job-board/acme/job/p3' });
  });

  it('ignores answers of the wrong shape', () => {
    for (const ats of ['greenhouse', 'lever', 'ashby', 'smartrecruiters', 'careerpuck']) {
      expect(normalise(ats, 'acme', null)).toEqual([]);
      expect(normalise(ats, 'acme', { jobs: 'x', content: 1 })).toEqual([]);
    }
  });
});

describe('helpers', () => {
  it('cleans place keywords', () => {
    expect(cleanPlaces(' Pune, india ,remote,pune ')).toEqual(['india', 'pune', 'remote']);
    expect(cleanPlaces('')).toEqual([]);
    expect(cleanPlaces('pune;drop table')).toBeNull();
    expect(cleanPlaces(Array.from({ length: 11 }, (_, i) => `p${'a'.repeat(i)}`).join(','))).toBeNull();
  });

  it('matches places and remote', () => {
    const r = { places: 'bengaluru · india', remote: false };
    expect(inPlaces(r, ['india'])).toBe(true);
    expect(inPlaces(r, ['pune'])).toBe(false);
    expect(inPlaces({ ...r, remote: true }, ['remote'])).toBe(true);
    expect(inPlaces(r, [])).toBe(true);
  });

  it('turns HTML into text without scripts and caps it', () => {
    expect(htmlToText('<p>Hi&nbsp;there</p><script>alert(1)</script><br>Bye &#8211; now')).toBe('Hi there\n\nBye – now');
    expect(htmlToText(`<p>${'x'.repeat(9000)}</p>`)).toHaveLength(8000);
  });
});

describe('/api/feeds', () => {
  it('calls only the fixed host for each board', async () => {
    const hosts = {};
    for (const ats of ['greenhouse', 'lever', 'ashby', 'smartrecruiters', 'careerpuck']) {
      const fetchImpl = vi.fn(async () => Response.json(ats === 'smartrecruiters' ? srPage([], 0) : ats === 'lever' ? [] : { jobs: [] }));
      await call(`ats=${ats}&slug=acme`, fetchImpl);
      const [url, init] = fetchImpl.mock.calls[0];
      hosts[ats] = new URL(url).host;
      expect(init.redirect).toBe('error');
    }
    expect(hosts).toEqual({
      greenhouse: 'boards-api.greenhouse.io', lever: 'api.lever.co', ashby: 'api.ashbyhq.com', smartrecruiters: 'api.smartrecruiters.com', careerpuck: 'api.careerpuck.com',
    });
  });

  it('refuses unknown boards, odd slugs and odd places without calling anyone', async () => {
    const fetchImpl = vi.fn();
    for (const q of ['ats=workday&slug=acme', 'ats=lever&slug=../admin', 'ats=lever&slug=a%2Fb', 'ats=lever&slug=', 'ats=lever&slug=acme&places=%3Cscript%3E', 'ats=lever&slug=evil.example%2F']) {
      const res = await call(q, fetchImpl);
      expect(res.status).toBe(400);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('answers the roles in the places, newest first, and every key', async () => {
    const res = await call('ats=greenhouse&slug=acme&places=india', vi.fn(async () => Response.json(GREENHOUSE)));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe(CACHE);
    expect(CACHE).toMatch(/s-maxage=1800/);
    const body = await res.json();
    expect(body).toMatchObject({ company: 'Acme', total: 2, complete: true, keys: ['greenhouse:acme:8352145', 'greenhouse:acme:2'] });
    expect(body.roles.map(r => r.title)).toEqual(['Data Analyst']);
    expect(body.roles[0]).not.toHaveProperty('places');
  });

  it(`sends at most ${MAX_ROLES} roles`, async () => {
    const jobs = Array.from({ length: 200 }, (_, i) => ({ id: i + 1, title: `Role ${i}`, location: { name: 'Pune' }, absolute_url: `https://acme.example/${i}` }));
    const body = await (await call('ats=greenhouse&slug=acme', vi.fn(async () => Response.json({ jobs })))).json();
    expect(body.roles).toHaveLength(MAX_ROLES);
    expect(body.keys).toHaveLength(200);
  });

  it('pages through SmartRecruiters and says when it got everything', async () => {
    const ids = n => Array.from({ length: n }, (_, i) => 1000 + i);
    const fetchImpl = vi.fn(async url => {
      const offset = Number(new URL(url).searchParams.get('offset'));
      return Response.json(srPage(offset === 0 ? ids(100) : ids(30).map(i => i + 100), 130));
    });
    const body = await (await call('ats=smartrecruiters&slug=Acme&places=mumbai', fetchImpl)).json();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(body).toMatchObject({ total: 130, complete: true });

    const short = await fetchFeed('smartrecruiters', 'Acme', { fetchImpl: vi.fn(async () => Response.json(srPage(ids(100), 5000))) });
    expect(short.complete).toBe(false);
  });

  it('passes on a missing board and never caches failures', async () => {
    let res = await call('ats=lever&slug=nobody', vi.fn(async () => new Response('{}', { status: 404 })));
    expect(res.status).toBe(404);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    res = await call('ats=lever&slug=acme', vi.fn(async () => new Response('busy', { status: 503 })));
    expect(res.status).toBe(502);
    res = await call('ats=lever&slug=acme', vi.fn(async () => new Response('not json')));
    expect(res.status).toBe(502);
    res = await call('ats=lever&slug=acme', vi.fn(async () => { throw new TypeError('network'); }));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBeTruthy();
  });
});
