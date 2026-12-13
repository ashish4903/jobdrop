import { useSyncExternalStore } from 'react';

// Paths the site knows. Anything else is a 404.
// Job ids are Supabase UUIDs.
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/** "/job/<id>?q=x" -> { page: 'job', id, query } */
export function parseRoute(path = '/', search = '') {
  const clean = path.replace(/\/+$/, '') || '/';
  const query = new URLSearchParams(search);
  if (clean === '/') return { page: 'home', query };
  if (clean === '/about') return { page: 'about', query };
  if (clean === '/saved') return { page: 'saved', query };
  if (clean === '/stories') return { page: 'stories', query };
  if (clean === '/share') return { page: 'share', query };
  if (clean === '/feedback') return { page: 'feedback', query };
  if (clean === '/admin') return { page: 'admin', query };
  const job = new RegExp(`^/job/(${UUID})$`, 'i').exec(clean);
  if (job) return { page: 'job', id: job[1].toLowerCase(), query };
  return { page: 'not-found', query };
}

const listeners = new Set();
const notify = () => listeners.forEach(fn => fn());

function subscribe(fn) {
  listeners.add(fn);
  window.addEventListener('popstate', fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('popstate', fn);
  };
}

const snapshot = () => window.location.pathname + window.location.search;

/** Moves to a same-site URL without a page reload. */
export function navigate(to, { replace = false } = {}) {
  if (to === snapshot()) return;
  window.history[replace ? 'replaceState' : 'pushState'](null, '', to);
  if (!replace) window.scrollTo(0, 0);
  notify();
}

/** The current route; re-renders when it changes. */
export function useRoute() {
  const url = useSyncExternalStore(subscribe, snapshot, () => '/');
  const [path, search = ''] = url.split('?');
  return parseRoute(path, search && `?${search}`);
}
