import { describe, expect, it } from 'vitest';
import { JOBS } from '../../test/jobs.fixture.js';
import {
  applyLink, daysLeft, deadlineLabel, filterJobs, filtersFromQuery, filtersToSearch, isOpen, locations,
  postedLabel, safeUrl, shareText, similarJobs, sortJobs, whatsappUrl,
} from './jobs.js';

const [dev, intern, support] = JOBS;
const ON = '2026-12-11';

describe('expiry', () => {
  it('counts days left, including the last day', () => {
    expect(daysLeft(dev, ON)).toBe(9);
    expect(daysLeft(support, '2026-12-12')).toBe(0);
    expect(daysLeft(support, '2026-12-13')).toBe(-1);
  });

  it('is open until the end of the last day', () => {
    expect(isOpen(support, '2026-12-12')).toBe(true);
    expect(isOpen(support, '2026-12-13')).toBe(false);
    expect(isOpen({ ...dev, status: 'closed' }, ON)).toBe(false);
  });

  it('labels the deadline', () => {
    expect(deadlineLabel(dev, ON)).toBe('9 days left');
    expect(deadlineLabel(support, '2026-12-11')).toBe('1 day left');
    expect(deadlineLabel(support, '2026-12-12')).toBe('Last day today');
    expect(deadlineLabel(support, '2026-12-13')).toBe('Expired');
  });

  it('labels the posting date', () => {
    const now = new Date('2026-12-11T12:00:00');
    expect(postedLabel(new Date('2026-12-11T08:00:00'), now)).toBe('Today');
    expect(postedLabel(new Date('2026-12-10T08:00:00'), now)).toBe('Yesterday');
    expect(postedLabel(new Date('2026-12-08T08:00:00'), now)).toBe('3 days ago');
    expect(postedLabel(new Date('2026-11-20T08:00:00'), now)).toBe('20 Nov');
  });
});

describe('filters', () => {
  const titles = f => filterJobs(JOBS, f).map(j => j.title);

  it('searches title, company, skills and field, every word', () => {
    expect(titles({ q: 'react' })).toEqual(['Frontend Developer']);
    expect(titles({ q: 'sample' })).toEqual(['Data Analyst Intern']);
    expect(titles({ q: 'sql intern' })).toEqual(['Data Analyst Intern']);
    expect(titles({ q: 'customer support' })).toEqual(['Customer Support Executive']);
    expect(titles({ q: 'react sql' })).toEqual([]);
  });

  it('filters by type, mode, experience, field and location', () => {
    expect(titles({ type: 'internship' })).toEqual(['Data Analyst Intern']);
    expect(titles({ mode: 'remote' })).toEqual(['Customer Support Executive']);
    expect(titles({ exp: 'fresher' })).toEqual(['Data Analyst Intern', 'Customer Support Executive']);
    expect(titles({ cat: 'software' })).toEqual(['Frontend Developer']);
    expect(titles({ loc: 'pune' })).toEqual(['Frontend Developer', 'Data Analyst Intern']);
    expect(titles({ loc: 'Pune', exp: 'fresher' })).toEqual(['Data Analyst Intern']);
  });

  it('round-trips through the URL and ignores unknown keys', () => {
    const f = filtersFromQuery(new URLSearchParams('?q=react&type=internship&evil=1&loc='));
    expect(f).toEqual({ q: 'react', type: 'internship' });
    expect(filtersToSearch(f)).toBe('?q=react&type=internship');
    expect(filtersToSearch({})).toBe('');
  });

  it('lists locations, most common first', () => {
    expect(locations(JOBS)).toEqual(['Pune', 'Mumbai']);
  });
});

describe('applying and sharing', () => {
  it('prefers the company link, then email, then the original post', () => {
    expect(applyLink(dev)).toMatchObject({ href: 'https://example.com/jobs/1', external: true });
    expect(applyLink(intern).href).toBe('mailto:hr@example.com?subject=Application%3A%20Data%20Analyst%20Intern');
    expect(applyLink(support).href).toBe('https://www.linkedin.com/posts/example-3');
    expect(applyLink({ title: 'x' })).toBeNull();
  });

  it('never renders a non-https link', () => {
    expect(safeUrl('javascript:alert(1)')).toBe('');
    expect(safeUrl('http://example.com')).toBe('');
    expect(safeUrl('https://example.com/a')).toBe('https://example.com/a');
    expect(applyLink({ title: 'x', apply_url: 'javascript:alert(1)', apply_email: 'a@b.co?cc=x@y.z' })).toBeNull();
  });

  it('builds a short WhatsApp message with the link', () => {
    const text = shareText(intern, 'https://jobdrop.example/job/2');
    expect(text).toBe('*Data Analyst Intern* at Sample Analytics\n📍 Mumbai, Pune\n💼 Internship · Fresher\nApply here: https://jobdrop.example/job/2');
    expect(shareText(support, 'u')).toContain('📍 Remote');
    expect(whatsappUrl('a b&c')).toBe('https://wa.me/?text=a%20b%26c');
  });
});

describe('quick filters, sorting and similar jobs', () => {
  it('filters to jobs closing within 7 days', () => {
    const f = { soon: '1', on: ON };
    expect(filterJobs(JOBS, f).map(j => j.title)).toEqual(['Customer Support Executive']);
  });

  it('sorts newest first or closing soonest first', () => {
    expect(sortJobs(JOBS).map(j => j.title)).toEqual(['Data Analyst Intern', 'Frontend Developer', 'Customer Support Executive']);
    expect(sortJobs(JOBS, 'closing').map(j => j.title)).toEqual(['Customer Support Executive', 'Frontend Developer', 'Data Analyst Intern']);
  });

  it('suggests similar jobs by field, city, level and skills', () => {
    const more = [
      ...JOBS,
      { ...dev, id: 'a', title: 'React Engineer', created_at: '2026-12-09T00:00:00Z' },
      { ...dev, id: 'b', title: 'Chef', category: 'other', location: 'Delhi', experience: '5+', skills: [], work_mode: 'onsite' },
    ];
    const titles = similarJobs(dev, more).map(j => j.title);
    expect(titles[0]).toBe('React Engineer');
    expect(titles).toContain('Data Analyst Intern'); // shares Pune
    expect(titles).not.toContain('Chef');
    expect(titles).not.toContain('Frontend Developer'); // never itself
  });
});
