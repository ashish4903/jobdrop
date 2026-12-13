import { describe, expect, it } from 'vitest';
import { parseRoute } from './router.js';

const ID = '3f2b8c1e-9a4d-4e7f-b123-0a1b2c3d4e5f';

describe('parseRoute', () => {
  it('knows the main pages', () => {
    expect(parseRoute('/').page).toBe('home');
    expect(parseRoute('/about').page).toBe('about');
    expect(parseRoute('/about/').page).toBe('about');
    expect(parseRoute('/admin').page).toBe('admin');
    expect(parseRoute('/saved').page).toBe('saved');
    expect(parseRoute('/stories').page).toBe('stories');
    expect(parseRoute('/share').page).toBe('share');
    expect(parseRoute('/feedback').page).toBe('feedback');
  });

  it('reads a job id', () => {
    expect(parseRoute(`/job/${ID}`)).toMatchObject({ page: 'job', id: ID });
    expect(parseRoute(`/job/${ID.toUpperCase()}`).id).toBe(ID);
  });

  it('rejects anything that is not a job id', () => {
    expect(parseRoute('/job/123').page).toBe('not-found');
    expect(parseRoute(`/job/${ID}/extra`).page).toBe('not-found');
    expect(parseRoute('/jobs').page).toBe('not-found');
  });

  it('keeps the query string', () => {
    expect(parseRoute('/', '?q=react&type=internship').query.get('type')).toBe('internship');
  });
});
