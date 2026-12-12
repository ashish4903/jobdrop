// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { JOBS } from '../test/jobs.fixture.js';
import { escapeHtml, jobMeta, jobPosting, renderHead, robots, siteUrlFrom, sitemap } from './_lib/seo.js';

const INDEX = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const [dev, intern, support] = JOBS;
const URL_ = 'https://jobdrop.example/job/x';

describe('link previews', () => {
  it('describes a job in one line', () => {
    expect(jobMeta(dev)).toEqual({
      title: 'Frontend Developer at Example Tech',
      description: '📍 Pune · Hybrid | 💼 Full-time · 1–3 years | ⏳ Apply by 20 Dec 2026. Build web screens. Apply at https://example.com/jobs/1.',
    });
    expect(jobMeta({ ...dev, description: 'word '.repeat(100) }).description.length).toBeLessThanOrEqual(200);
  });

  it('replaces the head tags and escapes everything', () => {
    const out = renderHead(INDEX, {
      title: 'Dev <script>alert(1)</script> & "co"', description: 'x', url: URL_, image: 'https://jobdrop.example/og-image.png',
    });
    expect(out.match(/<title>/g)).toHaveLength(1);
    expect(out.match(/property="og:title"/g)).toHaveLength(1);
    expect(out.match(/name="description"/g)).toHaveLength(1);
    expect(out).toContain('<title>Dev &lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;co&quot;</title>');
    expect(out).not.toContain('<script>alert');
    expect(out).toContain('<meta property="og:image" content="https://jobdrop.example/og-image.png">');
    expect(out).toContain('<script type="module" src="/src/main.jsx"></script>'); // the app itself is untouched
  });

  it('can mark a page noindex and embed JSON-LD safely', () => {
    const out = renderHead(INDEX, { title: 't', description: 'd', url: URL_, image: 'i', noindex: true, jsonLd: { a: '</script><script>x' } });
    expect(out).toContain('<meta name="robots" content="noindex">');
    expect(out).toContain('{"a":"\\u003c/script>\\u003cscript>x"}');
  });

  it('escapes HTML', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });
});

describe('Google for Jobs (JobPosting)', () => {
  it('has the required fields', () => {
    const d = jobPosting(dev, URL_);
    expect(d).toMatchObject({
      '@type': 'JobPosting', title: 'Frontend Developer', datePosted: '2026-12-10', validThrough: '2026-12-20T23:59:59',
      employmentType: 'FULL_TIME', hiringOrganization: { name: 'Example Tech' }, directApply: false, skills: 'React, JavaScript, CSS',
      jobLocation: [{ address: { addressLocality: 'Pune', addressCountry: 'IN' } }],
      experienceRequirements: { monthsOfExperience: 12 },
    });
    expect(d.description).toBe('<p>Build web screens.<br>Apply at https://example.com/jobs/1.</p>');
  });

  it('handles several cities, interns, remote jobs and empty descriptions', () => {
    const i = jobPosting(intern, URL_, { countryCode: 'US' });
    expect(i.employmentType).toBe('INTERN');
    expect(i.experienceRequirements).toBe('no requirements');
    expect(i.jobLocation.map(p => p.address.addressLocality)).toEqual(['Mumbai', 'Pune']);
    expect(i.jobLocation[0].address.addressCountry).toBe('US');
    const r = jobPosting(support, URL_);
    expect(r).toMatchObject({ jobLocationType: 'TELECOMMUTE', applicantLocationRequirements: { name: 'IN' } });
    expect(r.jobLocation).toBeUndefined();
    expect(r.description).toBe('<p>Customer Support Executive at Demo Services.</p>');
  });

  it('escapes HTML in the description', () => {
    expect(jobPosting({ ...dev, description: '<b>hi</b>' }, URL_).description).toBe('<p>&lt;b&gt;hi&lt;/b&gt;</p>');
  });
});

describe('sitemap, robots and site address', () => {
  it('lists the pages and open jobs', () => {
    const xml = sitemap('https://jobdrop.example', [{ id: 'abc', created_at: '2026-12-10T09:00:00Z', updated_at: '2026-12-11T09:00:00Z' }]);
    expect(xml).toContain('<loc>https://jobdrop.example/</loc>');
    expect(xml).toContain('<loc>https://jobdrop.example/about</loc>');
    expect(xml).toContain('<loc>https://jobdrop.example/stories</loc>');
    expect(xml).toContain('<url><loc>https://jobdrop.example/job/abc</loc><lastmod>2026-12-11</lastmod></url>');
  });

  it('keeps search engines out of the admin page', () => {
    expect(robots('https://jobdrop.example')).toBe('User-agent: *\nAllow: /\nDisallow: /admin\n\nSitemap: https://jobdrop.example/sitemap.xml\n');
  });

  it('works out the site address', () => {
    const req = (url, headers = {}) => new Request(url, { headers });
    expect(siteUrlFrom(req('https://a.vercel.app/api/job'))).toBe('https://a.vercel.app');
    expect(siteUrlFrom(req('http://internal/api/job', { 'x-forwarded-host': 'jobdrop.example', 'x-forwarded-proto': 'https' }))).toBe('https://jobdrop.example');
    expect(siteUrlFrom(req('https://a.vercel.app/x'), { SITE_URL: 'https://jobs.example.in' })).toBe('https://jobs.example.in');
    expect(siteUrlFrom(req('https://a.vercel.app/x'), { SITE_URL: 'javascript:x' })).toBe('https://a.vercel.app');
  });
});
