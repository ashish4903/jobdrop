import { describe, expect, it, vi } from 'vitest';
import { JOB_FIELDS, LIST_FIELDS, fetchJob, fetchOpenJobs, posterUrl } from './api.js';

const config = { url: 'https://proj.supabase.co', anonKey: 'sb_publishable_test' };
const ok = body => vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(body) });

describe('api', () => {
  it('asks only for open jobs, newest first, with the public key', async () => {
    const fetchImpl = ok([]);
    await fetchOpenJobs({ fetchImpl, config, on: '2026-12-11', direct: true });
    const [url, init] = fetchImpl.mock.calls[0];
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe('https://proj.supabase.co/rest/v1/jobs');
    expect(u.searchParams.get('status')).toBe('eq.published');
    expect(u.searchParams.get('expires_on')).toBe('gte.2026-12-11');
    expect(u.searchParams.get('order')).toBe('created_at.desc');
    expect(init.headers.apikey).toBe('sb_publishable_test');
    expect(init.headers.Authorization).toBeUndefined();
    expect(u.searchParams.get('select').split(',')).not.toContain('description');
  });

  it('gives visitors the cached list from /api/jobs', async () => {
    const fetchImpl = ok([{ id: 'a' }]);
    expect(await fetchOpenJobs({ fetchImpl, config, direct: false })).toEqual([{ id: 'a' }]);
    expect(fetchImpl.mock.calls[0][0]).toBe('/api/jobs');
    const failing = vi.fn().mockResolvedValue({ ok: false, status: 502 });
    await expect(fetchOpenJobs({ fetchImpl: failing, direct: false })).rejects.toThrow('jobs_502');
  });

  it('keeps the list and single-job fields in step', () => {
    expect(LIST_FIELDS.split(',')).toEqual(JOB_FIELDS.split(',').filter(f => f !== 'description'));
  });

  it('returns one job or null', async () => {
    expect(await fetchJob('abc', { fetchImpl: ok([{ id: 'abc' }]), config })).toEqual({ id: 'abc' });
    expect(await fetchJob('abc', { fetchImpl: ok([]), config })).toBeNull();
  });

  it('fails clearly when the server or settings are missing', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    await expect(fetchOpenJobs({ fetchImpl, config, direct: true })).rejects.toThrow('jobs_503');
    await expect(fetchOpenJobs({ fetchImpl, config: { url: '', anonKey: '' }, direct: true })).rejects.toThrow('not_configured');
  });

  it('builds poster URLs safely', () => {
    expect(posterUrl('2026/a b.webp', config)).toBe('https://proj.supabase.co/storage/v1/object/public/posters/2026/a%20b.webp');
    expect(posterUrl(null, config)).toBe('');
  });
});
