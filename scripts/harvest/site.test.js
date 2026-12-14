// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  LIMITS, fetchSite, isJobLink, jobPostings, keyOf, linksIn, makeFetcher, nextPage, normUrl, pageRole, parseRobots,
  parseSitemap, postingRole, robotsAllows, siteOf,
} from './site.js';

const NOW = new Date('2026-12-13T08:00:00Z');
const FAST = { ...LIMITS, gapMs: 0 };

const html = (body, head = '') => `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;
const ld = data => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
const posting = (extra = {}) => ({
  '@context': 'https://schema.org', '@type': 'JobPosting', title: 'Backend Engineer',
  hiringOrganization: { '@type': 'Organization', name: 'Acme' },
  jobLocation: { '@type': 'Place', address: { addressLocality: 'Pune', addressRegion: 'MH', addressCountry: 'IN' } },
  employmentType: 'FULL_TIME', datePosted: '2026-12-01', validThrough: '2027-01-31',
  description: '<p>Build &amp; run APIs.</p><ul><li>Node</li><li>SQL</li></ul>', ...extra,
});
const JOB_TEXT = `<main><h1>Data Analyst</h1><p>Location: Bengaluru, India</p>
  <h2>About the role</h2><p>${'You will turn data into decisions for our teams. '.repeat(5)}</p>
  <h2>Responsibilities</h2><ul><li>Build dashboards</li><li>Work with product</li></ul>
  <h2>Requirements</h2><ul><li>2+ years of experience with SQL</li><li>Strong skills in Excel</li></ul>
  <a href="/jobs/apply?id=77">Apply now</a></main>`;

// A fake website: path -> string (HTML), or { status, body, type, headers }.
function site(pages, base = 'https://careers.acme.com') {
  const calls = [];
  const fetchImpl = vi.fn(async url => {
    calls.push(url);
    const u = new URL(url);
    const page = pages[`${u.origin === base ? '' : u.origin}${u.pathname}${u.search}`];
    if (page === undefined) return new Response('not found', { status: 404, headers: { 'content-type': 'text/html' } });
    const p = typeof page === 'string' ? { body: page } : page;
    const type = p.type || (u.pathname.endsWith('.xml') ? 'application/xml' : u.pathname.endsWith('.txt') ? 'text/plain' : 'text/html');
    return new Response(p.body ?? '', { status: p.status || 200, headers: { 'content-type': type, ...p.headers } });
  });
  return { fetchImpl, calls, fetcher: makeFetcher({ fetchImpl, gapMs: 0 }) };
}

describe('addresses', () => {
  it('finds the site a host belongs to', () => {
    expect(siteOf('careers.acme.com')).toBe('acme.com');
    expect(siteOf('jobs.acme.co.in')).toBe('acme.co.in');
    expect(siteOf('acme.io')).toBe('acme.io');
  });

  it('tidies links: https only, no #part, no tracking, no trailing slash', () => {
    expect(normUrl('/jobs/123/?utm_source=x&gh_jid=5#apply', 'https://acme.com/careers')).toBe('https://acme.com/jobs/123?gh_jid=5');
    expect(normUrl('http://acme.com/jobs/1')).toBe('');
    expect(normUrl('javascript:void(0)', 'https://acme.com')).toBe('');
    expect(normUrl('https://user:pw@acme.com/x')).toBe('');
  });

  it('tells job pages from lists, articles and other pages', () => {
    const list = 'https://acme.com/careers';
    const yes = [
      'https://acme.com/careers/jobs/12345', 'https://jobs.acme.com/job/senior-data-engineer-pune', 'https://acme.com/careers/details/29946',
      'https://acme.com/careers/jobs/160763e5-5036-404e-9e79-f5c38b466168', 'https://acme.com/apply?gh_jid=4455', 'https://acme.com/jobs/view?id=9',
      'https://careers.acme.com/positions/backend-engineer-node',
    ];
    const no = [
      list, 'https://acme.com/careers/jobs', 'https://acme.com/careers/learning-and-development', 'https://acme.com/careers/benefits',
      'https://acme.com/insights/blog/careers-at-acme/8-tips-for-new-joiners', 'https://acme.com/about/team-1234',
      'https://other.com/jobs/12345', 'https://acme.com/jobs/12345/brochure.pdf', 'https://acme.com/jobs?page=2', 'https://acme.com/en-in/careers/jobs',
    ];
    for (const u of yes) expect(isJobLink(u, list, 'acme.com'), u).toBe(true);
    for (const u of no) expect(isJobLink(u, list, 'acme.com'), u).toBe(false);
    expect(isJobLink('https://careers.acme.in/jobs/123', list, ['acme.com', 'acme.in'])).toBe(true);
  });

  it('gives each job page a stable key under the careers host', () => {
    const key = keyOf('careers.acme.com', 'https://careers.acme.com/jobs/1');
    expect(key).toMatch(/^site:careers\.acme\.com:[0-9a-f]{16}$/);
    expect(keyOf('careers.acme.com', 'https://careers.acme.com/jobs/1')).toBe(key);
    expect(keyOf('careers.acme.com', 'https://careers.acme.com/jobs/2')).not.toBe(key);
  });
});

describe('robots.txt', () => {
  const robots = parseRobots(`
    # comments are ignored
    User-agent: *
    Disallow: /private
    Allow: /private/jobs$
    Disallow: /*?search=

    User-agent: OtherBot
    User-agent: JobDropBot
    Disallow: /careers/secret

    Sitemap: https://acme.com/sitemap.xml
  `);

  it('reads groups and sitemaps', () => {
    expect(robots.sitemaps).toEqual(['https://acme.com/sitemap.xml']);
    expect(robots.groups).toHaveLength(2);
    expect(robots.groups[1].agents).toEqual(['otherbot', 'jobdropbot']);
  });

  it('follows our own group over "*", with the longest rule winning', () => {
    expect(robotsAllows(robots, '/careers/secret/1')).toBe(false);
    expect(robotsAllows(robots, '/private')).toBe(true); // "*" rules don't apply once a group names us
    const star = parseRobots('User-agent: *\nDisallow: /private\nAllow: /private/jobs$\nDisallow: /*?search=');
    expect(robotsAllows(star, '/private/x')).toBe(false);
    expect(robotsAllows(star, '/private/jobs')).toBe(true);
    expect(robotsAllows(star, '/private/jobs/1')).toBe(false);
    expect(robotsAllows(star, '/jobs?search=x')).toBe(false);
    expect(robotsAllows(star, '/jobs/1')).toBe(true);
    expect(robotsAllows(parseRobots(''), '/anything')).toBe(true);
    expect(robotsAllows({ groups: [], sitemaps: [], disallowAll: true }, '/')).toBe(false);
  });
});

describe('reading pages', () => {
  it('finds links, with HTML escapes undone', () => {
    const links = linksIn('<a class="x" href="/jobs/1?a=1&amp;b=2">Backend <b>Engineer</b></a><a href=\'https://acme.com/x\'>X</a><a>no link</a>', 'https://acme.com/careers');
    expect(links.map(l => [l.url, l.text])).toEqual([['https://acme.com/jobs/1?a=1&b=2', 'Backend Engineer'], ['https://acme.com/x', 'X']]);
  });

  it('finds the next page of a list', () => {
    expect(nextPage('<link rel="next" href="/careers?page=2">', 'https://acme.com/careers', 'acme.com')).toBe('https://acme.com/careers?page=2');
    expect(nextPage('<a href="/careers?p=3">Next</a>', 'https://acme.com/careers', 'acme.com')).toBe('https://acme.com/careers?p=3');
    expect(nextPage('<a href="https://other.com/p2">Next</a>', 'https://acme.com/careers', 'acme.com')).toBe('');
  });

  it('reads JobPosting data in every usual shape', () => {
    const graph = ld({ '@context': 'https://schema.org', '@graph': [{ '@type': 'WebPage' }, posting({ title: 'A' })] });
    const list = ld({ '@type': 'ItemList', itemListElement: [{ '@type': 'ListItem', item: posting({ title: 'B' }) }] });
    const array = ld([posting({ title: 'C', '@type': ['JobPosting'] })]);
    const broken = '<script type="application/ld+json">{ not json</script>';
    const newline = `<script type="application/ld+json">{"@type":"JobPosting","title":"D","description":"line one
line two"}</script>`;
    expect(jobPostings(graph + list + array + broken + newline).map(p => p.title)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('turns JobPosting data into a role, and spots expired ones', () => {
    const role = postingRole(posting(), 'https://acme.com/jobs/1', NOW);
    expect(role).toMatchObject({
      title: 'Backend Engineer', company: 'Acme', location: 'Pune, MH, IN', type: 'Full time', posted: '2026-12-01',
      url: 'https://acme.com/jobs/1', apply_url: 'https://acme.com/jobs/1', method: 'jsonld', remote: false,
    });
    expect(role.description).toBe('Build & run APIs.\n\n• Node\n• SQL');
    expect(postingRole(posting({ validThrough: '2026-11-30' }), 'https://acme.com/jobs/1', NOW)).toEqual({ expired: true });
    expect(postingRole(posting({ title: '' }), 'https://acme.com/jobs/1', NOW)).toBe(null);
    const remote = postingRole(posting({ jobLocation: undefined, jobLocationType: 'TELECOMMUTE', applicantLocationRequirements: { '@type': 'Country', name: 'India' } }), 'https://acme.com/jobs/2', NOW);
    expect(remote).toMatchObject({ remote: true, location: 'Remote, India' });
    expect(remote.places).toContain('india');
    const two = postingRole(posting({ jobLocation: [{ address: { addressLocality: 'Pune', addressCountry: { name: 'India' } } }, { address: 'Mumbai, India' }] }), 'https://acme.com/jobs/3', NOW);
    expect(two.location).toBe('Pune, India · Mumbai, India');
  });

  it('reads a job page without job data by page rules, the text as the page has it', () => {
    const role = pageRole(html(`<nav>Home Jobs</nav>${JOB_TEXT}<footer>© Acme</footer>`), 'https://acme.com/jobs/77');
    expect(role).toMatchObject({
      title: 'Data Analyst', location: 'Bengaluru, India', method: 'page', url: 'https://acme.com/jobs/77', apply_url: 'https://acme.com/jobs/apply?id=77',
    });
    expect(role.description).toMatch(/^Data Analyst\nLocation: Bengaluru, India/);
    expect(role.description).not.toMatch(/Home Jobs|© Acme/);
    // A "Location" label with the value on the next line, and a country label.
    const labelled = pageRole(html(JOB_TEXT.replace('<p>Location: Bengaluru, India</p>', '<dt>Location</dt><dd>TW Pune</dd><dt>Country</dt><dd>India</dd>')), 'https://acme.com/jobs/78');
    expect(labelled.location).toBe('TW Pune, India');
  });

  it("doesn't take lists, articles or pages without an Apply button for jobs", () => {
    expect(pageRole(html(JOB_TEXT.replace('<h1>Data Analyst</h1>', '<h1>Careers</h1>')), 'https://acme.com/jobs/1')).toBe(null);
    expect(pageRole(html(JOB_TEXT.replace(/<a href[^>]*>Apply now<\/a>/, '<p>We hope you apply one day.</p>')), 'https://acme.com/jobs/1')).toBe(null);
    expect(pageRole(html('<main><h1>8 tips for your first week</h1><p>Short.</p><a href="/apply">Apply</a></main>'), 'https://acme.com/blog/1')).toBe(null);
    const button = pageRole(html(JOB_TEXT.replace(/<a href[^>]*>Apply now<\/a>/, '<button type="button"><span>Apply for this job</span></button>')), 'https://acme.com/jobs/1');
    expect(button?.apply_url).toBe('https://acme.com/jobs/1');
  });

  it('reads sitemaps and sitemap indexes', () => {
    const xml = `<?xml version="1.0"?><urlset><url><loc>https://acme.com/jobs/1?a=1&amp;b=2</loc></url><url><loc><![CDATA[https://acme.com/jobs/2]]></loc></url></urlset>`;
    expect(parseSitemap(xml)).toEqual({ indexes: [], urls: ['https://acme.com/jobs/1?a=1&b=2', 'https://acme.com/jobs/2'] });
    const index = '<sitemapindex><sitemap><loc>https://acme.com/sitemap-jobs.xml</loc></sitemap></sitemapindex>';
    expect(parseSitemap(index).indexes).toEqual(['https://acme.com/sitemap-jobs.xml']);
  });
});

describe('fetchSite', () => {
  const SOURCE = { slug: 'careers.acme.com', url: 'https://careers.acme.com/', known: {} };
  const listing = (...ids) => html(ids.map(id => `<a href="/jobs/${id}">Job ${id}</a>`).join('') + '<a href="/benefits">Benefits</a>');
  const jobPage = (id, extra = {}) => html(`<h1>Job ${id}</h1>`, ld(posting({ title: `Job ${id}`, ...extra })));

  it('reads job data from each new job page', async () => {
    const { fetcher, calls } = site({
      '/robots.txt': 'User-agent: *\nDisallow: /jobs/103',
      '/': listing(101, 102, 103),
      '/jobs/101': jobPage(101),
      '/jobs/102': html(JOB_TEXT.replace('Data Analyst', 'Job 102')),
    });
    const out = await fetchSite(SOURCE, { fetcher, now: NOW, limits: FAST });
    expect(out.roles.map(r => [r.title, r.method])).toEqual([['Job 101', 'jsonld'], ['Job 102', 'page']]);
    expect(out.roles[0].key).toBe(keyOf('careers.acme.com', 'https://careers.acme.com/jobs/101'));
    expect(out.keys).toHaveLength(3);
    expect(out.notJobs).toEqual([keyOf('careers.acme.com', 'https://careers.acme.com/jobs/103')]); // robots.txt: never opened
    expect(calls).not.toContain('https://careers.acme.com/jobs/103');
    expect(out.complete).toBe(true);
    expect(out.stats).toMatchObject({ found: 3, read: 3, jsonld: 1, page: 1 });
  });

  it('only opens new pages, and caps how many per run', async () => {
    const known = { [keyOf('careers.acme.com', 'https://careers.acme.com/jobs/101')]: 'https://careers.acme.com/jobs/101' };
    const { fetcher, calls } = site({ '/': listing(101, 102, 103, 104), '/jobs/102': jobPage(102), '/jobs/103': jobPage(103), '/jobs/104': jobPage(104) });
    const out = await fetchSite({ ...SOURCE, known }, { fetcher, now: NOW, limits: { ...FAST, pages: 2 } });
    expect(calls).not.toContain('https://careers.acme.com/jobs/101');
    expect(out.roles.map(r => r.title)).toEqual(['Job 102', 'Job 103']);
    expect(out.stats.waiting).toBe(1);
    expect(out.keys).toHaveLength(4); // waiting pages still count as listed
  });

  it('counts a saved role as taken down only when its page is gone', async () => {
    const k = id => keyOf('careers.acme.com', `https://careers.acme.com/jobs/${id}`);
    const known = {
      [k(201)]: 'https://careers.acme.com/jobs/201', // page now 404
      [k(202)]: 'https://careers.acme.com/jobs/202', // unlinked, but the page is still a job
      [k(203)]: 'https://careers.acme.com/jobs/203', // expired
      [k(204)]: 'https://careers.acme.com/jobs/204', // server error: can't tell, so kept
      [k(999)]: '', // a page seen before that wasn't a job
    };
    const { fetcher } = site({
      '/': listing(101), '/jobs/101': jobPage(101), '/jobs/202': jobPage(202), '/jobs/203': jobPage(203, { validThrough: '2026-12-01' }),
      '/jobs/204': { status: 500, body: 'oops' },
    });
    const out = await fetchSite({ ...SOURCE, known }, { fetcher, now: NOW, limits: FAST });
    expect(out.keys.sort()).toEqual([k(101), k(202), k(204)].sort());
    expect(out.stats.gone).toBe(2);
  });

  it('marks expired and non-job pages so they are not opened again', async () => {
    const { fetcher } = site({ '/': listing(301, 302, 303), '/jobs/301': jobPage(301, { validThrough: '2026-01-01' }), '/jobs/302': html('<h1>Our offices</h1>'), '/jobs/303': { status: 503, body: '' } });
    const out = await fetchSite(SOURCE, { fetcher, now: NOW, limits: FAST });
    const k = id => keyOf('careers.acme.com', `https://careers.acme.com/jobs/${id}`);
    expect(out.roles).toEqual([]);
    expect(out.notJobs.sort()).toEqual([k(301), k(302)].sort()); // 303 failed: tried again next run
  });

  it('follows next pages, a landing page\'s "all jobs" link, and job data on the list itself', async () => {
    const { fetcher } = site({
      '/': html('<a href="/explore-jobs">Explore All Jobs</a>'),
      '/explore-jobs': html('<a href="/jobs/101">One</a><a rel="next" href="/explore-jobs?p=2">2</a>'),
      '/explore-jobs?p=2': html('<a href="/jobs/102">Two</a>', ld({ '@type': 'ItemList', itemListElement: [{ item: posting({ title: 'Three', url: 'https://careers.acme.com/jobs/103' }) }] })),
      '/jobs/101': jobPage(101), '/jobs/102': jobPage(102), '/jobs/103': html('<h1>Three</h1>'),
    });
    const out = await fetchSite(SOURCE, { fetcher, now: NOW, limits: FAST });
    expect(out.roles.map(r => r.title)).toEqual(['Job 101', 'Job 102', 'Three']); // Three from the list's job data
  });

  it('renders pages built by scripts, and follows a careers page that moved domain', async () => {
    const { fetcher } = site({
      '/': { status: 301, headers: { location: 'https://careers.acme.in/' } },
      'https://careers.acme.in/': html('<div id="app"></div>'),
      'https://careers.acme.in/jobs/505': jobPage(505),
    });
    const renderer = { html: vi.fn(async url => ({ url, html: html('<a href="/jobs/505">Five</a>') })) };
    const out = await fetchSite(SOURCE, { fetcher, renderer, now: NOW, limits: FAST });
    expect(renderer.html).toHaveBeenCalledWith('https://careers.acme.in/');
    expect(out.roles.map(r => [r.title, r.url])).toEqual([['Job 505', 'https://careers.acme.in/jobs/505']]);
    expect(out.stats.rendered).toBe(1);
  });

  it('uses the sitemap only when the careers page links to no job', async () => {
    const { fetcher } = site({
      '/robots.txt': 'Sitemap: https://careers.acme.com/sitemap.xml',
      '/': html('<p>See our openings below.</p>'),
      '/sitemap.xml': '<sitemapindex><sitemap><loc>https://careers.acme.com/sitemap-blog.xml</loc></sitemap><sitemap><loc>https://careers.acme.com/sitemap-jobs.xml</loc></sitemap></sitemapindex>',
      '/sitemap-jobs.xml': '<urlset><url><loc>https://careers.acme.com/jobs/707</loc></url><url><loc>https://careers.acme.com/about</loc></url></urlset>',
      '/jobs/707': jobPage(707),
    });
    const out = await fetchSite(SOURCE, { fetcher, now: NOW, limits: FAST });
    expect(out.roles.map(r => r.title)).toEqual(['Job 707']);
    expect(out.stats.sitemap).toBe(true);
  });

  it('explains why a careers page could not be read', async () => {
    const run = pages => fetchSite(SOURCE, { fetcher: site(pages).fetcher, now: NOW, limits: FAST }).catch(e => [e.code, e.message]);
    expect(await run({ '/robots.txt': 'User-agent: *\nDisallow: /', '/': listing(101) })).toEqual(['robots', expect.stringMatching(/robots\.txt/)]);
    expect(await run({ '/': { status: 403, body: '' } })).toEqual(['blocked', 'This site blocks automated visits.']);
    expect(await run({ '/': { status: 200, body: '', headers: { 'cf-mitigated': 'challenge' } } })).toEqual(['blocked', 'This site blocks automated visits.']);
    expect(await run({ '/': { status: 401, body: '' } })).toEqual(['login', 'The careers page needs a login.']);
    expect(await run({ '/': { status: 500, body: '' } })).toEqual(['failed', expect.stringMatching(/answered 500/)]);
    expect(await run({ '/': html('<a href="https://boards.greenhouse.io/acme">Jobs</a>') })).toEqual(['board', expect.stringMatching(/Greenhouse \(acme\)/)]);
    expect(await run({ '/': html('<p>No openings</p>') })).toEqual(['none', expect.stringMatching(/No job pages/)]);
    // A server error on robots.txt means "keep out".
    expect(await run({ '/robots.txt': { status: 500, body: '' }, '/': listing(101) })).toEqual(['robots', expect.any(String)]);
  });

  it('stops opening job pages once the site starts turning requests away', async () => {
    const pages = { '/': listing(101, 102, 103, 104, 105, 106) };
    for (let i = 101; i <= 106; i += 1) pages[`/jobs/${i}`] = { status: 429, body: '' };
    const { fetcher, calls } = site(pages);
    const out = await fetchSite(SOURCE, { fetcher, now: NOW, limits: FAST });
    expect(calls.filter(c => c.includes('/jobs/'))).toHaveLength(3);
    expect(out.stats.waiting).toBe(3);
  });
});

describe('fetchSite with the AI reader', () => {
  const SOURCE = { slug: 'careers.acme.com', url: 'https://careers.acme.com/', known: {} };
  // A fake AI: listing questions get `list`, job page questions get `page`.
  const fakeAi = ({ list = null, page = null, available = true } = {}) => ({
    configured: true,
    available,
    json: vi.fn(async (system, user) => (user.startsWith('Careers page:') ? list : page)),
  });
  const TEAM = html(`<main><p>We are hiring. Operations Lead — Mumbai, India. Write to us.</p>
    <a href="/team/backend-engineer">Backend Engineer</a><a href="/about">About</a><a href="https://other.com/x">Elsewhere</a></main>`);
  const inlineKey = title => keyOf('careers.acme.com', `https://careers.acme.com/\n${title}`);

  it('asks the AI only when the link rules find no job', async () => {
    const { fetcher } = site({ '/': html('<a href="/jobs/101">Job 101</a>'), '/jobs/101': html('<h1>Job 101</h1>', ld(posting({ title: 'Job 101' }))) });
    const ai = fakeAi();
    const out = await fetchSite(SOURCE, { fetcher, ai, now: NOW, limits: FAST });
    expect(out.roles.map(r => r.method)).toEqual(['jsonld']);
    expect(ai.json).not.toHaveBeenCalled();
  });

  it('follows the job links the AI points at, and keeps openings listed on the page', async () => {
    const { fetcher } = site({ '/': TEAM, '/team/backend-engineer': html('<h1>Backend Engineer</h1>', ld(posting())) });
    const ai = fakeAi({ list: { jobs: [1, 2], inline: [{ title: 'Operations Lead', location: 'Mumbai, India', apply_link: 2 }] } });
    const out = await fetchSite(SOURCE, { fetcher, ai, now: NOW, limits: FAST });
    // Only links on the company's own site are offered, numbered.
    expect(ai.json.mock.calls[0][1]).toContain('1 | Backend Engineer | https://careers.acme.com/team/backend-engineer');
    expect(ai.json.mock.calls[0][1]).not.toContain('other.com');
    expect(out.roles.map(r => [r.title, r.method, r.url])).toEqual([
      ['Backend Engineer', 'jsonld', 'https://careers.acme.com/team/backend-engineer'],
      ['Operations Lead', 'ai', 'https://careers.acme.com/'],
    ]);
    expect(out.roles[1]).toMatchObject({ key: inlineKey('operations lead'), location: 'Mumbai, India', apply_url: 'https://careers.acme.com/about' });
    expect(out.stats).toMatchObject({ aiInline: 1, aiListing: true });
    expect(out.complete).toBe(true);
  });

  it("reads a job page without job data with the AI, keeping the page's own words", async () => {
    const JOB = html('<main><h1>Store Manager</h1><p>Our store in Nagpur needs a manager to run the floor team.</p><a href="/apply/9">Apply</a></main>');
    const { fetcher } = site({ '/': html('<a href="/jobs/101">Store Manager</a>'), '/jobs/101': JOB });
    const ai = fakeAi({ page: { is_job: true, title: 'Store Manager', location: 'Nagpur', employment_type: '', remote: false, apply_link: 1 } });
    const out = await fetchSite(SOURCE, { fetcher, ai, now: NOW, limits: FAST });
    expect(out.roles).toHaveLength(1);
    expect(out.roles[0]).toMatchObject({
      title: 'Store Manager', location: 'Nagpur', method: 'ai', apply_url: 'https://careers.acme.com/apply/9',
      description: expect.stringContaining('needs a manager to run the floor team'),
    });
  });

  it('leaves job pages for the next run when the AI is out', async () => {
    const JOB = html('<main><h1>Store Manager</h1><p>Our store needs a manager.</p></main>');
    const { fetcher } = site({ '/': html('<a href="/jobs/101">Store Manager</a>'), '/jobs/101': JOB });
    const out = await fetchSite(SOURCE, { fetcher, ai: fakeAi({ available: false }), now: NOW, limits: FAST });
    expect(out.roles).toEqual([]);
    expect(out.notJobs).toEqual([]); // not marked as seen: read again next run
    expect(out.keys).toHaveLength(1);

    const run = fetchSite(SOURCE, { fetcher: site({ '/': TEAM }).fetcher, ai: fakeAi({ available: false }), now: NOW, limits: FAST });
    await expect(run).rejects.toMatchObject({ code: 'none', message: expect.stringMatching(/AI reading was not available/) });
  });

  it('judges saved openings listed on the page only by the AI reading that page', async () => {
    const known = { [inlineKey('operations lead')]: 'https://careers.acme.com/' };
    const again = await fetchSite({ ...SOURCE, known }, {
      fetcher: site({ '/': TEAM }).fetcher, ai: fakeAi({ list: { jobs: [], inline: [{ title: 'Operations Lead' }] } }), now: NOW, limits: FAST,
    });
    expect(again.roles).toEqual([]); // known: not saved twice
    expect(again.keys).toEqual([inlineKey('operations lead')]);
    expect(again.stats.gone).toBe(0);

    const gone = await fetchSite({ ...SOURCE, known }, {
      fetcher: site({ '/': TEAM, '/team/backend-engineer': html('<h1>Backend Engineer</h1>', ld(posting())) }).fetcher,
      ai: fakeAi({ list: { jobs: [1], inline: [] } }), now: NOW, limits: FAST,
    });
    expect(gone.keys).not.toContain(inlineKey('operations lead'));
    expect(gone.stats.gone).toBe(1);

    // The link rules found jobs, so the AI didn't read the page: the saved opening stays.
    const kept = await fetchSite({ ...SOURCE, known }, {
      fetcher: site({ '/': html('<a href="/jobs/101">Job 101</a>'), '/jobs/101': html('', ld(posting())) }).fetcher,
      ai: fakeAi(), now: NOW, limits: FAST,
    });
    expect(kept.keys).toContain(inlineKey('operations lead'));
    expect(kept.stats.gone).toBe(0);
  });
});

describe('makeFetcher', () => {
  it('waits between requests to one host', async () => {
    const fetchImpl = vi.fn(async () => new Response('', { status: 404, headers: { 'content-type': 'text/html' } }));
    const fetcher = makeFetcher({ fetchImpl, gapMs: 60 });
    const t = Date.now();
    await fetcher.get('https://acme.com/a');
    await fetcher.get('https://acme.com/b');
    expect(Date.now() - t).toBeGreaterThanOrEqual(110); // robots.txt, a, b: two gaps
  });

  it('refuses addresses that are not public https pages, and checks every redirect', async () => {
    const fetchImpl = vi.fn(async url => (url.endsWith('/robots.txt')
      ? new Response('', { status: 404 })
      : new Response('', { status: 302, headers: { location: 'https://127.0.0.1/admin' } })));
    const fetcher = makeFetcher({ fetchImpl, gapMs: 0 });
    expect((await fetcher.get('http://acme.com/')).ok).toBe(false);
    expect((await fetcher.get('https://localhost/')).ok).toBe(false);
    const r = await fetcher.get('https://acme.com/jobs');
    expect(r.ok).toBe(false);
    expect(fetchImpl.mock.calls.map(c => c[0])).not.toContain('https://127.0.0.1/admin');
    expect(fetchImpl.mock.calls[1][1].headers['User-Agent']).toMatch(/JobDropBot/);
  });
});
