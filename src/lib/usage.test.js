import { describe, expect, it } from 'vitest';
import { FREE_DB_BYTES, formatBytes, oldJobs, percent } from './usage.js';

describe('usage helpers', () => {
  it('formats sizes and percentages', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(20 * 1024)).toBe('20 KB');
    expect(formatBytes(12.34 * 1024 * 1024)).toBe('12.3 MB');
    expect(percent(FREE_DB_BYTES / 4, FREE_DB_BYTES)).toBe(25);
    expect(percent(FREE_DB_BYTES * 2, FREE_DB_BYTES)).toBe(100);
  });

  it('finds jobs that ended more than 60 days ago', () => {
    const today = '2026-12-12';
    const jobs = [
      { id: 'open', status: 'published', expires_on: '2027-01-01' },
      { id: 'recently-expired', status: 'published', expires_on: '2026-11-01' },
      { id: 'long-expired', status: 'published', expires_on: '2026-10-01' },
      { id: 'recently-closed', status: 'closed', expires_on: '2027-01-01', updated_at: '2026-12-01T10:00:00Z' },
      { id: 'long-closed', status: 'closed', expires_on: '2027-01-01', updated_at: '2026-09-01T10:00:00Z' },
    ];
    expect(oldJobs(jobs, today).map(j => j.id)).toEqual(['long-expired', 'long-closed']);
  });
});
