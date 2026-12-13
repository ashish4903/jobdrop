import { describe, expect, it } from 'vitest';
import { BOARDS, boardUrl, findBoards, findSystem, parseBoardLink } from './boards.js';

describe('API and embed links', () => {
  it('reads the company name from each board API path', () => {
    expect(parseBoardLink('https://boards-api.greenhouse.io/v1/boards/acme/jobs')).toEqual({ ats: 'greenhouse', slug: 'acme' });
    expect(parseBoardLink('https://api.lever.co/v0/postings/acme?mode=json')).toEqual({ ats: 'lever', slug: 'acme' });
    expect(parseBoardLink('https://api.ashbyhq.com/posting-api/job-board/acme')).toEqual({ ats: 'ashby', slug: 'acme' });
    expect(parseBoardLink('https://api.smartrecruiters.com/v1/companies/Acme/postings')).toEqual({ ats: 'smartrecruiters', slug: 'Acme' });
    expect(parseBoardLink('https://api.careerpuck.com/v1/public/job-boards/acme')).toEqual({ ats: 'careerpuck', slug: 'acme' });
  });

  it('refuses paths that are not a company', () => {
    expect(parseBoardLink('https://api.lever.co/v1/postings/acme')).toBeNull();
    expect(parseBoardLink('https://boards.greenhouse.io/embed/job_board/js')).toBeNull();
    expect(parseBoardLink('https://jobs.lever.co/')).toBeNull();
    expect(parseBoardLink('https://jobs.ashbyhq.com/api/x')).toBeNull();
  });
});

describe('Workday links', () => {
  it('reads the tenant, data centre and site from each link form', () => {
    const want = { ats: 'workday', slug: 'acme.wd5.External' };
    expect(parseBoardLink('https://acme.wd5.myworkdayjobs.com/External')).toEqual(want);
    expect(parseBoardLink('https://acme.wd5.myworkdayjobs.com/en-US/External')).toEqual(want);
    expect(parseBoardLink('acme.wd5.myworkdayjobs.com/External/job/Pune-India/Data-Analyst_JR1234')).toEqual(want);
    expect(parseBoardLink('https://acme.wd5.myworkdayjobs.com/wday/cxs/acme/External/jobs')).toEqual(want);
    expect(parseBoardLink('https://postman.wd108.myworkdayjobs.com/careers')).toEqual({ ats: 'workday', slug: 'postman.wd108.careers' });
  });

  it('refuses Workday links without a careers site', () => {
    for (const bad of [
      'https://acme.wd5.myworkdayjobs.com/', 'https://acme.wd5.myworkdayjobs.com/en-US', 'https://acme.wd5.myworkdayjobs.com/job/x',
      'https://www.myworkdayjobs.com/External', 'https://acme.myworkdayjobs.com/External', 'https://acme.wd5.myworkdayjobs.com.evil.example/External',
    ]) {
      expect(parseBoardLink(bad), bad).toBeNull();
    }
  });

  it('finds a Workday board on a careers page', () => {
    expect(findBoards('<a href="https://acme.wd3.myworkdayjobs.com/External">See all jobs</a>')).toEqual([{ ats: 'workday', slug: 'acme.wd3.External' }]);
  });
});

describe('boardUrl', () => {
  it('gives a careers-page link that reads back to the same board', () => {
    for (const ats of Object.keys(BOARDS)) {
      const slug = ats === 'workday' ? 'acme-1.wd5.External_IN' : 'Acme-1';
      const link = boardUrl({ ats, slug });
      expect(link).toMatch(/^https:\/\//);
      expect(parseBoardLink(link)).toEqual({ ats, slug });
    }
    expect(boardUrl({ ats: 'taleo', slug: 'acme' })).toBe('');
  });
});

describe('findBoards', () => {
  it('finds each kind of board in a careers page', () => {
    expect(findBoards('<a href="https://job-boards.greenhouse.io/acme/jobs/1">Open roles</a>')).toEqual([{ ats: 'greenhouse', slug: 'acme' }]);
    expect(findBoards('<iframe src="https://jobs.lever.co/acme?embed=true"></iframe>')).toEqual([{ ats: 'lever', slug: 'acme' }]);
    expect(findBoards('<script src="https://jobs.ashbyhq.com/acme/embed?version=2"></script>')).toEqual([{ ats: 'ashby', slug: 'acme' }]);
    expect(findBoards("<a href='https://careers.smartrecruiters.com/AcmeGroup'>Jobs</a>")).toEqual([{ ats: 'smartrecruiters', slug: 'AcmeGroup' }]);
    expect(findBoards('<a href="//app.careerpuck.com/job-board/acme">Jobs</a>')).toEqual([{ ats: 'careerpuck', slug: 'acme' }]);
  });

  it('reads the Greenhouse embed script, escaped HTML and JSON links', () => {
    expect(findBoards('<script src="https://boards.greenhouse.io/embed/job_board/js?for=acme&amp;b=x"></script>'))
      .toEqual([{ ats: 'greenhouse', slug: 'acme' }]);
    expect(findBoards('{"jobsUrl":"https:\\/\\/api.lever.co\\/v0\\/postings\\/acme"}')).toEqual([{ ats: 'lever', slug: 'acme' }]);
    expect(findBoards('fetch(`https://boards-api.greenhouse.io/v1/boards/acme/jobs`)')).toEqual([{ ats: 'greenhouse', slug: 'acme' }]);
  });

  it('puts the most-mentioned board first and lists each once', () => {
    const html = `
      <a href="https://jobs.lever.co/partner">A partner</a>
      <a href="https://jobs.ashbyhq.com/acme/1">Role 1</a>
      <a href="https://jobs.ashbyhq.com/ACME/2">Role 2</a>`;
    expect(findBoards(html)).toEqual([{ ats: 'ashby', slug: 'acme' }, { ats: 'lever', slug: 'partner' }]);
  });

  it('ignores look-alike hosts and pages without a board', () => {
    expect(findBoards('<a href="https://greenhouse.io.evil.example/acme">x</a>')).toEqual([]);
    expect(findBoards('<a href="https://www.greenhouse.io/blog">Greenhouse blog</a>')).toEqual([]);
    expect(findBoards('<a href="https://notlever.co/acme">x</a> jobs.lever.co without a link')).toEqual([]);
    expect(findBoards('')).toEqual([]);
    expect(findBoards(null)).toEqual([]);
  });
});

describe('findSystem', () => {
  it('names hiring systems Company feeds cannot read', () => {
    expect(findSystem('<a href="https://acme.wd5.myworkdayjobs.com/External">Jobs</a>')).toBe('Workday');
    expect(findSystem('https://careers-acme.icims.com/jobs')).toBe('iCIMS');
    expect(findSystem('https://acme.darwinbox.in/ms/candidate/careers')).toBe('Darwinbox');
    expect(findSystem('<p>We are hiring</p>')).toBe('');
  });
});
