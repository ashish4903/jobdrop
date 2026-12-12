import { describe, expect, it, vi } from 'vitest';
import { EMPTY_STORY, checkStory, storyName } from './stories.js';
import { fetchStories, submitStory } from './api.js';

const good = { ...EMPTY_STORY, story: 'Found my first analyst job here within two weeks!', consent: true };
const config = { url: 'https://proj.supabase.co', anonKey: 'sb_publishable_test' };

describe('checkStory', () => {
  it('accepts a story and drops empty optional fields', () => {
    const { row, errors } = checkStory({ ...good, first_name: ' Priya ', role: ' Data   Analyst ' });
    expect(errors).toEqual({});
    expect(row).toEqual({ first_name: 'Priya', role: 'Data Analyst', story: good.story, consent: true });
    expect(checkStory(good).row).toMatchObject({ first_name: null, role: null });
  });

  it('needs consent and a real story', () => {
    const { errors } = checkStory({ ...EMPTY_STORY, story: 'Too short' });
    expect(Object.keys(errors).sort()).toEqual(['consent', 'story']);
    expect(checkStory({ ...good, story: 'x'.repeat(601) }).errors.story).toMatch(/under 600/);
  });

  it('keeps contact details and full names out', () => {
    expect(checkStory({ ...good, first_name: 'Priya Sharma' }).errors.first_name).toBeTruthy();
    expect(checkStory({ ...good, story: `${good.story} Mail priya@example.com` }).errors.story).toMatch(/email/);
    expect(checkStory({ ...good, story: `${good.story} Call +91 98765 43210` }).errors.story).toMatch(/phone/);
    expect(checkStory({ ...good, role: 'Analyst 9876543210' }).errors.role).toBeTruthy();
    expect(checkStory({ ...good, story: `${good.story} Got 3 offers in 2026.` }).errors).toEqual({});
  });

  it('shows Anonymous without a name', () => {
    expect(storyName({ first_name: null })).toBe('Anonymous');
    expect(storyName({ first_name: 'Rahul' })).toBe('Rahul');
  });
});

describe('stories api', () => {
  it('reads only approved stories', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve([]) });
    await fetchStories({ fetchImpl, config });
    const u = new URL(fetchImpl.mock.calls[0][0]);
    expect(u.pathname).toBe('/rest/v1/stories');
    expect(u.searchParams.get('status')).toBe('eq.approved');
  });

  it('sends only the four allowed fields', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true });
    await submitStory({ ...checkStory(good).row, status: 'approved', id: 'x' }, { fetchImpl, config });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://proj.supabase.co/rest/v1/stories');
    expect(init.method).toBe('POST');
    expect(init.headers.Prefer).toBe('return=minimal');
    expect(Object.keys(JSON.parse(init.body)).sort()).toEqual(['consent', 'first_name', 'role', 'story']);
  });

  it('reports a full review queue as an error', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 400 });
    await expect(submitStory(checkStory(good).row, { fetchImpl, config })).rejects.toThrow('story_400');
  });
});
