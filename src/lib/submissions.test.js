import { describe, expect, it, vi } from 'vitest';
import { EMPTY_SHARE, checkShare, cleanLink, hasPhone } from './submissions.js';
import { findOpenJobByLink, submitJob } from './api.js';
import { checkForm, EMPTY_FORM } from './jobForm.js';

const config = { url: 'https://proj.supabase.co', anonKey: 'sb_publishable_test' };
const POST = 'https://www.linkedin.com/posts/acme_hiring-activity-7140123456789012345-AbCd';

describe('cleanLink', () => {
  it('keeps https links and drops tracking', () => {
    expect(cleanLink(` ${POST}?utm_source=share&utm_medium=member_android `)).toBe(POST);
    expect(cleanLink('https://careers.example.com/jobs/1?id=42&rcm=x#apply')).toBe('https://careers.example.com/jobs/1?id=42');
  });

  it('rejects anything that is not a plain https link', () => {
    for (const bad of ['http://x.example', 'javascript:alert(1)', 'linkedin.com/posts/x', 'https://x y.com', 'https://localhost/a', '']) {
      expect(cleanLink(bad)).toBe('');
    }
  });
});

describe('checkShare', () => {
  it('turns a form into the four fields the database accepts', () => {
    const { row, errors } = checkShare({ ...EMPTY_SHARE, url: POST, note: ' Data Analyst, Pune. Mail cv@acme.example ', first_name: ' Priya ', credit: true });
    expect(errors).toEqual({});
    expect(row).toEqual({ url: POST, note: 'Data Analyst, Pune. Mail cv@acme.example', first_name: 'Priya', credit: true });
  });

  it('needs a link, and credit only with a name', () => {
    expect(checkShare(EMPTY_SHARE).errors.url).toMatch(/Paste the link/);
    expect(checkShare({ ...EMPTY_SHARE, url: 'www.example.com' }).errors.url).toMatch(/https/);
    expect(checkShare({ ...EMPTY_SHARE, url: POST, credit: true }).row.credit).toBe(false);
  });

  it('refuses phone numbers and full names, but not long ids in links', () => {
    expect(checkShare({ ...EMPTY_SHARE, url: POST, note: 'Call 98765 43210' }).errors.note).toMatch(/phone/);
    expect(checkShare({ ...EMPTY_SHARE, url: POST, first_name: 'Priya Sharma' }).errors.first_name).toBeTruthy();
    expect(hasPhone(`Apply: ${POST}`)).toBe(false);
  });
});

describe('share api', () => {
  it('sends only the four allowed fields', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true });
    await submitJob({ ...checkShare({ ...EMPTY_SHARE, url: POST }).row, status: 'x' }, { fetchImpl, config });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://proj.supabase.co/rest/v1/submissions');
    expect(Object.keys(JSON.parse(init.body)).sort()).toEqual(['credit', 'first_name', 'note', 'url']);
  });

  it('looks for an open job with the same link', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve([{ id: 'j1' }]) });
    expect(await findOpenJobByLink(POST, { fetchImpl, config, on: '2026-12-11' })).toEqual({ id: 'j1' });
    const u = new URL(fetchImpl.mock.calls[0][0]);
    expect(u.searchParams.get('or')).toBe(`(apply_url.eq."${POST}",source_url.eq."${POST}")`);
    expect(u.searchParams.get('expires_on')).toBe('gte.2026-12-11');
  });
});

describe('job credit', () => {
  const valid = { ...EMPTY_FORM, title: 'Data Analyst', company: 'Acme', apply_url: 'https://acme.example/a' };
  it('saves a first-name credit, or none', () => {
    expect(checkForm({ ...valid, shared_by: ' Priya ' }).row.shared_by).toBe('Priya');
    expect(checkForm(valid).row.shared_by).toBeNull();
    expect(checkForm({ ...valid, shared_by: 'Priya S' }).errors.shared_by).toBeTruthy();
  });
});
