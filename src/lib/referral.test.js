import { beforeEach, describe, expect, it } from 'vitest';
import { markApplied, markPrompted, shouldPrompt, siteShareText } from './referral.js';

const day = s => new Date(`${s}T10:00:00Z`);

describe('referral prompt', () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

  it('waits for a tap on Apply', () => {
    expect(shouldPrompt(day('2026-12-11'))).toBe(false);
    markApplied();
    expect(shouldPrompt(day('2026-12-11'))).toBe(true);
  });

  it('shows at most once a week', () => {
    markApplied();
    markPrompted(day('2026-12-11'));
    expect(shouldPrompt(day('2026-12-11'))).toBe(false); // flag cleared
    markApplied();
    expect(shouldPrompt(day('2026-12-17'))).toBe(false);
    expect(shouldPrompt(day('2026-12-18'))).toBe(true);
  });

  it('stores only a date, and survives broken values', () => {
    markApplied();
    markPrompted(day('2026-12-11'));
    expect(localStorage.getItem('jobdrop:refer-shown')).toBe('2026-12-11');
    localStorage.setItem('jobdrop:refer-shown', 'garbage');
    markApplied();
    expect(shouldPrompt(day('2026-12-11'))).toBe(true);
  });

  it('shares the plain site link, without tracking', () => {
    const text = siteShareText('https://jobdrop-rho.vercel.app');
    expect(text).toContain('JobDrop');
    expect(text.endsWith('https://jobdrop-rho.vercel.app')).toBe(true);
    expect(text).not.toMatch(/ref=|utm_/);
  });
});
