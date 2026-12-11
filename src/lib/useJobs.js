import { useCallback, useEffect, useState } from 'react';
import { fetchJob, fetchOpenJobs } from './api.js';

// The list is kept for the visit, so opening a job and coming back is instant.
let cached = null;

/** Forget the cached list (after the admin adds or changes a job). */
export function clearJobsCache() {
  cached = null;
}

/** { jobs, error, loading, retry } for the open job list. */
export function useJobs() {
  const [state, setState] = useState(() => ({ jobs: cached, error: null, loading: !cached }));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchOpenJobs({ signal: ctrl.signal })
      .then(jobs => {
        cached = jobs;
        setState({ jobs, error: null, loading: false });
      })
      .catch(error => {
        if (ctrl.signal.aborted) return;
        setState(s => ({ jobs: s.jobs, error, loading: false }));
      });
    return () => ctrl.abort();
  }, [attempt]);

  const retry = useCallback(() => {
    setState(s => ({ ...s, error: null, loading: true }));
    setAttempt(n => n + 1);
  }, []);

  return { ...state, retry };
}

/** { job, error, loading } for one job; uses the list if it's already loaded. */
export function useJob(id) {
  const fromList = cached?.find(j => j.id === id) ?? null;
  const [state, setState] = useState({ id, job: fromList, error: null, loading: !fromList });

  useEffect(() => {
    if (fromList) return undefined;
    const ctrl = new AbortController();
    fetchJob(id, { signal: ctrl.signal })
      .then(job => setState({ id, job, error: null, loading: false }))
      .catch(error => !ctrl.signal.aborted && setState({ id, job: null, error, loading: false }));
    return () => ctrl.abort();
  }, [id, fromList]);

  if (fromList) return { job: fromList, error: null, loading: false };
  if (state.id !== id) return { job: null, error: null, loading: true };
  return state;
}
