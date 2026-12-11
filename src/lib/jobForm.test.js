import { describe, expect, it } from 'vitest';
import { EMPTY_FORM, checkForm, formFromJob, mergeParsed } from './jobForm.js';
import { JOBS } from '../../test/jobs.fixture.js';

const valid = { ...EMPTY_FORM, title: 'Frontend Developer', company: 'Example Tech', apply_url: 'https://example.com/a' };

describe('checkForm', () => {
  it('turns a valid form into a database row', () => {
    const { row, errors } = checkForm({ ...valid, skills: ' React, CSS ,React,', location: ' Pune ' }, '2026-12-11');
    expect(errors).toEqual({});
    expect(row).toMatchObject({
      title: 'Frontend Developer', location: 'Pune', skills: ['React', 'CSS'],
      apply_email: null, source_url: null, last_date: null, poster_path: null, status: 'published',
    });
  });

  it('needs a title, a company and a way to apply', () => {
    const { errors } = checkForm(EMPTY_FORM);
    expect(Object.keys(errors).sort()).toEqual(['apply_url', 'company', 'title']);
  });

  it('accepts an email or the original post instead of a link', () => {
    expect(checkForm({ ...valid, apply_url: '', apply_email: 'hr@example.com' }).errors).toEqual({});
    expect(checkForm({ ...valid, apply_url: '', source_url: 'https://www.linkedin.com/posts/x' }).errors).toEqual({});
  });

  it('rejects unsafe links, bad emails, past dates and unknown values', () => {
    const { errors } = checkForm({
      ...valid, apply_url: 'http://x.example', source_url: 'javascript:alert(1)', apply_email: 'a@b.co?cc=c@d.e',
      last_date: '2026-12-01', job_type: 'gig', skills: Array.from({ length: 21 }, (_, i) => `s${i}`).join(','),
    }, '2026-12-11');
    expect(Object.keys(errors).sort()).toEqual(['apply_email', 'apply_url', 'job_type', 'last_date', 'skills', 'source_url']);
  });
});

describe('form helpers', () => {
  it('loads a job for editing', () => {
    const form = formFromJob(JOBS[0]);
    expect(form.skills).toBe('React, JavaScript, CSS');
    expect(form.apply_email).toBe('');
    expect(checkForm(form).errors).toEqual({});
  });

  it('fills only empty fields from a pasted post', () => {
    const form = { ...EMPTY_FORM, title: 'Typed title', experience: '3-5' };
    const next = mergeParsed(form, { title: 'Parsed', company: 'Acme', experience: 'fresher', job_type: 'internship', skills: ['A', 'B'] });
    expect(next).toMatchObject({ title: 'Typed title', company: 'Acme', experience: '3-5', job_type: 'internship', skills: 'A, B' });
  });
});
