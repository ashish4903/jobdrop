import { describe, expect, it } from 'vitest';
import { beforeSend, cleanUrl } from './analytics.js';

const SITE = 'https://jobdrop-rho.vercel.app';

describe('cleanUrl', () => {
  it('sends nothing for the admin pages', () => {
    expect(cleanUrl(`${SITE}/admin`)).toBeNull();
    expect(cleanUrl(`${SITE}/admin/?new&shared=1`)).toBeNull();
    expect(cleanUrl('not a url')).toBeNull();
    expect(cleanUrl(undefined)).toBeNull();
  });

  it('keeps list filters and campaign tags, and drops everything else', () => {
    expect(cleanUrl(`${SITE}/?cat=it&mode=remote&q=my%20name&utm_source=whatsapp#top`))
      .toBe(`${SITE}/?cat=it&mode=remote&utm_source=whatsapp`);
    expect(cleanUrl(`${SITE}/share?text=Hiring%20at%20Acme%2C%20call%2098765&url=https%3A%2F%2Flinkedin.com%2Fx`)).toBe(`${SITE}/share`);
    expect(cleanUrl(`${SITE}/job/0b8f3c2e-1d2a-4b5c-9e8f-123456789abc`)).toBe(`${SITE}/job/0b8f3c2e-1d2a-4b5c-9e8f-123456789abc`);
  });
});

describe('beforeSend', () => {
  it('passes a cleaned event on, or drops it', () => {
    expect(beforeSend({ type: 'pageview', url: `${SITE}/saved?x=1` })).toEqual({ type: 'pageview', url: `${SITE}/saved` });
    expect(beforeSend({ type: 'pageview', url: `${SITE}/admin` })).toBeNull();
  });
});
