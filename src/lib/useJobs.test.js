import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const listJob = { id: 'a', title: 'Frontend Developer', status: 'published' };
let full;
vi.mock('./api.js', () => ({
  fetchOpenJobs: vi.fn(async () => [listJob]),
  fetchJob: vi.fn(async () => full),
}));
const { useJob, useJobs, clearJobsCache } = await import('./useJobs.js');

describe('useJob', () => {
  beforeEach(() => clearJobsCache());

  it('shows the listed job at once, then fills in the description', async () => {
    full = { ...listJob, description: 'Build web screens.' };
    const list = renderHook(() => useJobs());
    await waitFor(() => expect(list.result.current.jobs).toHaveLength(1));
    const { result } = renderHook(() => useJob('a'));
    expect(result.current.job).toEqual(listJob);
    await waitFor(() => expect(result.current.job.description).toBe('Build web screens.'));
  });

  it('reports a job that is no longer open', async () => {
    full = null;
    const { result } = renderHook(() => useJob('gone'));
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current).toEqual({ job: null, error: null, loading: false }));
  });
});
