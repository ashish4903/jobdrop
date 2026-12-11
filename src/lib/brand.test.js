import { describe, expect, it } from 'vitest';
import { hueFor, isNew, monogram, postedToday } from './brand.js';

describe('brand helpers', () => {
  it('makes company letter badges', () => {
    expect(monogram('Example Tech')).toBe('ET');
    expect(monogram('acme')).toBe('A');
    expect(monogram('(Stealth) startup')).toBe('SS');
    expect(monogram('')).toBe('?');
  });

  it('gives each company a stable colour', () => {
    expect(hueFor('Acme')).toBe(hueFor('acme'));
    expect(hueFor('Acme')).not.toBe(hueFor('Example Tech'));
    expect(hueFor('Acme')).toBeGreaterThanOrEqual(0);
    expect(hueFor('Acme')).toBeLessThan(360);
  });

  it('marks new jobs', () => {
    const now = new Date('2026-12-11T12:00:00Z').getTime();
    expect(isNew({ created_at: '2026-12-10T13:00:00Z' }, now)).toBe(true);
    expect(isNew({ created_at: '2026-12-09T11:00:00Z' }, now)).toBe(false);
    const local = new Date('2026-12-11T15:00:00');
    expect(postedToday({ created_at: new Date('2026-12-11T01:00:00').toISOString() }, local)).toBe(true);
    expect(postedToday({ created_at: new Date('2026-12-10T23:00:00').toISOString() }, local)).toBe(false);
  });
});
