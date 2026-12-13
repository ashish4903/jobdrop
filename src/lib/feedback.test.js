import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_FEEDBACK, checkFeedback, cleanContact, cleanPage, rememberVote, resetVotesCache, useVote } from './feedback.js';
import { sendVote, submitFeedback } from './api.js';
import { renderHook } from '@testing-library/react';

const config = { url: 'https://proj.supabase.co', anonKey: 'sb_publishable_test' };
const JOB = '11111111-1111-4111-8111-111111111111';

describe('checkFeedback', () => {
  it('builds the five fields, with optional contact and page', () => {
    const { row, errors } = checkFeedback({ rating: 5, kind: 'praise', message: '  Love it!  ', contact: ' reader@example.com ' }, '/job/x');
    expect(errors).toEqual({});
    expect(row).toEqual({ rating: 5, kind: 'praise', message: 'Love it!', contact: 'reader@example.com', page: '/job/x' });
    expect(checkFeedback({ ...EMPTY_FEEDBACK, message: 'Nice site' }).row).toEqual({ rating: null, kind: 'other', message: 'Nice site', contact: null, page: null });
  });

  it('needs a message and a usable contact if one is given', () => {
    expect(checkFeedback({ ...EMPTY_FEEDBACK, message: 'hi' }).errors.message).toBeTruthy();
    expect(checkFeedback({ ...EMPTY_FEEDBACK, message: 'Nice site', contact: 'call me' }).errors.contact).toBeTruthy();
  });

  it('ignores unknown ratings and kinds', () => {
    const { row } = checkFeedback({ rating: 9, kind: 'spam', message: 'Nice site' });
    expect(row).toMatchObject({ rating: null, kind: 'other' });
  });
});

describe('contact and page', () => {
  it('accepts emails and phone numbers only', () => {
    expect(cleanContact('+91 98765 43210')).toBe('+91 98765 43210');
    expect(cleanContact('(022) 2345-6789')).toBe('(022) 2345-6789');
    expect(cleanContact('a@b.co')).toBe('a@b.co');
    for (const bad of ['12345', 'hello', 'a@b', '1234567890123456', 'x'.repeat(260)]) expect(cleanContact(bad)).toBe('');
  });

  it('keeps same-site paths only', () => {
    expect(cleanPage('/job/abc')).toBe('/job/abc');
    for (const bad of ['https://evil.example', '//evil.example', 'job', '/a b', '']) expect(cleanPage(bad)).toBeNull();
  });
});

describe('votes on this device', () => {
  beforeEach(() => { localStorage.clear(); resetVotesCache(); });

  it('remembers one answer per job', () => {
    const { result, rerender } = renderHook(() => useVote(JOB));
    expect(result.current).toBeUndefined();
    rememberVote(JOB, true);
    rerender();
    expect(result.current).toBe(true);
    expect(JSON.parse(localStorage.getItem('jobdrop:votes'))).toEqual({ [JOB]: true });
  });

  it('ignores broken data', () => {
    localStorage.setItem('jobdrop:votes', JSON.stringify({ x: true, [JOB]: 'yes' }));
    const { result } = renderHook(() => useVote(JOB));
    expect(result.current).toBeUndefined();
  });
});

describe('feedback api', () => {
  it('sends only the allowed fields', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true });
    await submitFeedback({ ...checkFeedback({ message: 'Nice site' }).row, id: 'x' }, { fetchImpl, config });
    await sendVote(JOB, true, { fetchImpl, config });
    const [[url1, init1], [url2, init2]] = fetchImpl.mock.calls;
    expect(url1).toBe('https://proj.supabase.co/rest/v1/feedback');
    expect(Object.keys(JSON.parse(init1.body)).sort()).toEqual(['contact', 'kind', 'message', 'page', 'rating']);
    expect(url2).toBe('https://proj.supabase.co/rest/v1/job_votes');
    expect(JSON.parse(init2.body)).toEqual({ job_id: JOB, helpful: true });
  });
});
