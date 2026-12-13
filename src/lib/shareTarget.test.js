import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { clearShared, hasShareParams, peekShared, readShared, stashShared } from './shareTarget.js';

const q = obj => new URLSearchParams(obj);

describe('readShared', () => {
  it('finds the link inside the text, the way LinkedIn shares a post', () => {
    const got = readShared(q({ text: 'Check out this post: https://www.linkedin.com/posts/acme_hiring-123?utm_source=share&rcm=x' }));
    expect(got).toEqual({ url: 'https://www.linkedin.com/posts/acme_hiring-123', note: 'Check out this post:' });
  });

  it('prefers the url field and keeps title and text once each', () => {
    const got = readShared(q({ title: 'Data Analyst, Pune', text: 'Data Analyst, Pune', url: 'https://jobs.example.com/1' }));
    expect(got).toEqual({ url: 'https://jobs.example.com/1', note: 'Data Analyst, Pune' });
  });

  it('keeps shared text without a link, and drops unusable links', () => {
    expect(readShared(q({ text: "We're hiring a tester in Nagpur" }))).toEqual({ url: '', note: "We're hiring a tester in Nagpur" });
    expect(readShared(q({ url: 'http://insecure.example.com' }))).toBeNull();
    expect(readShared(q({ url: 'javascript:alert(1)' }))).toBeNull();
    expect(readShared(q({}))).toBeNull();
  });

  it('takes the last link as the post, keeping other links in the note', () => {
    const got = readShared(q({ text: 'Apply: https://careers.example.com/42\nhttps://www.linkedin.com/posts/a-1' }));
    expect(got).toEqual({ url: 'https://www.linkedin.com/posts/a-1', note: 'Apply: https://careers.example.com/42' });
  });

  it('trims a link that ends a sentence and caps the note', () => {
    expect(readShared(q({ text: 'Apply at https://jobs.example.com/2.' })).url).toBe('https://jobs.example.com/2');
    expect(readShared(q({ text: 'x'.repeat(9000) })).note.length).toBe(3000);
  });

  it('knows a share from a normal visit', () => {
    expect(hasShareParams(q({ text: 'a' }))).toBe(true);
    expect(hasShareParams(q({ from: '/job/x' }))).toBe(false);
  });
});

describe('stash for the admin form', () => {
  beforeEach(() => sessionStorage.clear());

  it('round-trips, re-checks the link and clears', () => {
    stashShared({ url: 'https://jobs.example.com/1?utm_medium=x', note: 'Hi' });
    expect(peekShared()).toEqual({ url: 'https://jobs.example.com/1', note: 'Hi' });
    clearShared();
    expect(peekShared()).toBeNull();
  });

  it('ignores broken data', () => {
    sessionStorage.setItem('jobdrop:shared', '{"url":1}');
    expect(peekShared()).toBeNull();
    sessionStorage.setItem('jobdrop:shared', 'not json');
    expect(peekShared()).toBeNull();
  });
});

describe('app manifest', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));

  it('shares to /share with the fields the page reads', () => {
    expect(manifest.share_target).toEqual({ action: '/share', method: 'GET', params: { title: 'title', text: 'text', url: 'url' } });
    expect(manifest.display).toBe('standalone');
  });

  it('lists icons that exist', () => {
    const sizes = manifest.icons.map(i => i.sizes);
    expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
    expect(manifest.icons.some(i => i.purpose === 'maskable')).toBe(true);
    for (const icon of manifest.icons) expect(() => readFileSync(`public${icon.src}`)).not.toThrow();
  });
});
