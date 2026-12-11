import { describe, expect, it } from 'vitest';
import { guessCategory, parseDate, parseExperience, parseJobType, parsePost, parseWorkMode } from './parsePost.js';

const NOW = new Date('2026-12-11T12:00:00');

describe('parseDate', () => {
  it('reads the common formats, day first', () => {
    expect(parseDate('20 Dec 2026', NOW)).toBe('2026-12-20');
    expect(parseDate('20th December, 2026', NOW)).toBe('2026-12-20');
    expect(parseDate('December 20, 2026', NOW)).toBe('2026-12-20');
    expect(parseDate('20/12/2026', NOW)).toBe('2026-12-20');
    expect(parseDate('05-01-27', NOW)).toBe('2027-01-05');
    expect(parseDate('2026-12-20', NOW)).toBe('2026-12-20');
    expect(parseDate('31 Dec', NOW)).toBe('2026-12-31');
  });

  it('rejects impossible or missing dates', () => {
    expect(parseDate('31/02/2026', NOW)).toBe('');
    expect(parseDate('ASAP', NOW)).toBe('');
  });
});

describe('field guesses', () => {
  it('maps experience to a level', () => {
    expect(parseExperience('Freshers can apply')).toBe('fresher');
    expect(parseExperience('0-1 years')).toBe('fresher');
    expect(parseExperience('1-2 yrs')).toBe('1-3');
    expect(parseExperience('2+ years')).toBe('1-3');
    expect(parseExperience('3 to 5 years')).toBe('3-5');
    expect(parseExperience('7+ years')).toBe('5+');
    expect(parseExperience('Good communication')).toBe('');
  });

  it('reads job type and work mode', () => {
    expect(parseJobType('Summer Internship with stipend')).toBe('internship');
    expect(parseJobType('6-month contract role')).toBe('contract');
    expect(parseJobType('Part-time tutor')).toBe('part-time');
    expect(parseJobType('Software Engineer')).toBe('full-time');
    expect(parseWorkMode('Remote (India)')).toBe('remote');
    expect(parseWorkMode('Pune - Hybrid')).toBe('hybrid');
    expect(parseWorkMode('Work from home')).toBe('remote');
    expect(parseWorkMode('Mumbai office')).toBe('onsite');
  });

  it('guesses the field from the title first', () => {
    expect(guessCategory('Data Analyst', 'We use Python')).toBe('data');
    expect(guessCategory('React Developer')).toBe('software');
    expect(guessCategory('SRE III')).toBe('software');
    expect(guessCategory('Site Reliability Engineer')).toBe('software');
    expect(guessCategory('Cloud Engineer (AWS)')).toBe('software');
    expect(guessCategory('UI/UX Designer')).toBe('design');
    expect(guessCategory('HR Recruiter')).toBe('hr');
    expect(guessCategory('Executive', 'customer support voice process')).toBe('support');
    expect(guessCategory('Associate', 'nothing useful')).toBe('other');
  });
});

describe('parsePost', () => {
  it('reads a labelled post', () => {
    const post = `🚀 We're Hiring!

Role: Frontend Developer
Company: Example Tech
📍 Location: Pune (Hybrid)
Experience: 1-3 years
Skills: React, JavaScript, CSS
Last date to apply: 20 Dec 2026
Apply here: https://example.com/careers/123
Or share your CV at hr@example.com

#hiring #react`;
    expect(parsePost(post, NOW)).toEqual({
      title: 'Frontend Developer',
      company: 'Example Tech',
      location: 'Pune (Hybrid)',
      experience: '1-3',
      skills: ['React', 'JavaScript', 'CSS'],
      last_date: '2026-12-20',
      apply_url: 'https://example.com/careers/123',
      apply_email: 'hr@example.com',
      job_type: 'full-time',
      work_mode: 'hybrid',
      category: 'software',
      description: post.trim(),
    });
  });

  it('reads a sentence-style post', () => {
    const post = 'Sample Analytics is hiring a Data Analyst Intern in Mumbai! Freshers welcome. Apply: https://forms.gle/abc123 #internship';
    const out = parsePost(post, NOW);
    expect(out).toMatchObject({
      company: 'Sample Analytics', title: 'Data Analyst Intern', experience: 'fresher',
      job_type: 'internship', category: 'data', apply_url: 'https://forms.gle/abc123',
    });
  });

  it('keeps LinkedIn links as the original post, not the apply link', () => {
    const out = parsePost('Hiring: Java Developer\nhttps://www.linkedin.com/posts/someone_hiring-123\nhttps://careers.example.com/java', NOW);
    expect(out.source_url).toBe('https://www.linkedin.com/posts/someone_hiring-123');
    expect(out.apply_url).toBe('https://careers.example.com/java');
  });

  it('flags phone numbers so they can be removed', () => {
    expect(parsePost('Call +91 98765 43210 or 022-2345-6789. Apply: https://x.example/apply', NOW).phones)
      .toEqual(['+91 98765 43210', '022-2345-6789']);
    expect(parsePost('Apply at https://x.example/jobs/12345678901', NOW).phones).toBeUndefined();
  });

  it('ignores http links and returns nothing for empty text', () => {
    expect(parsePost('Apply: http://insecure.example/apply', NOW).apply_url).toBeUndefined();
    expect(parsePost('   ', NOW)).toEqual({});
  });
});
