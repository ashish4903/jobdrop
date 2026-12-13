import { useCallback, useEffect, useState } from 'react';
import { fetchJob, fetchOpenJobs } from './api.js';
import { isAdminDevice } from './saved.js';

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
    // The admin sees changes at once; visitors get the cached list.
    fetchOpenJobs({ signal: ctrl.signal, direct: import.meta.env.DEV || isAdminDevice() })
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

/**
 * { job, error, loading } for one job. The list has no descriptions, so the full job is
 * always loaded; a job already in the list shows at once and fills in when it arrives.
 * If the full job comes back empty, the job is no longer open.
 */
export function useJob(id) {
  const fromList = cached?.find(j => j.id === id) ?? null;
  const [state, setState] = useState({ id, full: undefined, error: null });

  useEffect(() => {
    const ctrl = new AbortController();
    fetchJob(id, { signal: ctrl.signal })
      .then(job => setState({ id, full: job, error: null }))
      .catch(error => !ctrl.signal.aborted && setState({ id, full: undefined, error }));
    return () => ctrl.abort();
  }, [id]);

  const mine = state.id === id ? state : { full: undefined, error: null };
  if (mine.full !== undefined) return { job: mine.full, error: null, loading: false };
  if (fromList) return { job: fromList, error: null, loading: false };
  if (mine.error) return { job: null, error: mine.error, loading: false };
  return { job: null, error: null, loading: true };
}
