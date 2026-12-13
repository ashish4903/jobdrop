// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { JOBS } from '../test/jobs.fixture.js';
import { CACHE, handler } from './jobs.js';
import { LIST_FIELDS } from './_lib/supabase.js';
import { LIST_FIELDS as CLIENT_FIELDS } from '../src/lib/api.js';

const env = { VITE_SUPABASE_URL: 'https://proj.supabase.co', VITE_SUPABASE_ANON_KEY: 'sb_publishable_test' };
const now = new Date('2026-12-11T12:00:00Z');
const call = fetchImpl => handler(new Request('https://jobdrop.example/api/jobs'), { fetchImpl, env, now });

describe('/api/jobs', () => {
  it('returns open jobs without descriptions, cached at the edge', async () => {
    const fetchImpl = vi.fn(async () => Response.json(JOBS));
    const res = await call(fetchImpl);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe(CACHE);
    expect(CACHE).toMatch(/s-maxage=120/);
    expect(await res.json()).toEqual(JOBS);
    const u = new URL(fetchImpl.mock.calls[0][0]);
    expect(u.searchParams.get('select').split(',')).not.toContain('description');
    expect(u.searchParams.get('status')).toBe('eq.published');
    expect(u.searchParams.get('expires_on')).toBe('gte.2026-12-11');
    expect(fetchImpl.mock.calls[0][1].headers.apikey).toBe('sb_publishable_test');
  });

  it('is never cached when the database fails', async () => {
    const res = await call(vi.fn(async () => new Response('x', { status: 500 })));
    expect(res.status).toBe(502);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('asks for the same fields as the browser', () => {
    expect(LIST_FIELDS.split(',').sort()).toEqual(CLIENT_FIELDS.split(',').sort());
  });
});
