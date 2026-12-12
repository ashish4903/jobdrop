import { useEffect, useState } from 'react';
import { fetchStories } from './api.js';

// Kept for the visit, like the job list.
let cached = null;

/** Approved stories (empty while loading or if they can't be loaded: they're optional). */
export function useStories() {
  const [stories, setStories] = useState(cached);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchStories({ signal: ctrl.signal })
      .then(rows => { cached = rows; setStories(rows); })
      .catch(() => !ctrl.signal.aborted && setStories(s => s || []));
    return () => ctrl.abort();
  }, []);

  return stories;
}
