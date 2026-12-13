// Saved jobs and the admin flag, kept only in this browser (localStorage).
// Nothing here is ever sent anywhere.
import { useSyncExternalStore } from 'react';

const SAVED_KEY = 'jobdrop:saved';
const ADMIN_KEY = 'jobdrop:admin';
const MAX_SAVED = 200;
const ID = /^[0-9a-f-]{36}$/i;

const listeners = new Set();
const notify = () => listeners.forEach(fn => fn());

function read(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // storage blocked (private mode on some browsers)
  }
}

function write(key, value) {
  try {
    if (value == null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage full or blocked: saving just doesn't persist.
  }
  notify();
}

function subscribe(fn) {
  listeners.add(fn);
  const onStorage = e => (e.key === SAVED_KEY || e.key === ADMIN_KEY) && fn(); // other tabs
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('storage', onStorage);
  };
}

/** Saved job ids, newest first. Bad or foreign data in storage is ignored. */
export function parseSaved(raw) {
  try {
    const list = JSON.parse(raw || '[]');
    return Array.isArray(list) ? [...new Set(list.filter(id => typeof id === 'string' && ID.test(id)))].slice(0, MAX_SAVED) : [];
  } catch {
    return [];
  }
}

export const getSaved = () => parseSaved(read(SAVED_KEY));

export function toggleSaved(id) {
  const list = getSaved();
  const next = list.includes(id) ? list.filter(x => x !== id) : [id, ...list].slice(0, MAX_SAVED);
  write(SAVED_KEY, JSON.stringify(next));
  return next.includes(id);
}

export function removeSaved(ids) {
  const drop = new Set(ids);
  write(SAVED_KEY, JSON.stringify(getSaved().filter(id => !drop.has(id))));
}

// useSyncExternalStore needs a stable snapshot, so compare the raw string.
let lastRaw = null;
let lastList = [];
function savedSnapshot() {
  const raw = read(SAVED_KEY);
  if (raw !== lastRaw) {
    lastRaw = raw;
    lastList = parseSaved(raw);
  }
  return lastList;
}

export const useSaved = () => useSyncExternalStore(subscribe, savedSnapshot, () => lastList);

// ----- Admin shortcut (only a hint for showing the header link; the server decides access) -----

export const setAdminHint = on => write(ADMIN_KEY, on ? '1' : null);
/** True on a device where the admin has signed in (not a security check: only a UI hint). */
export const isAdminDevice = () => read(ADMIN_KEY) === '1';
export const useAdminHint = () => useSyncExternalStore(subscribe, () => read(ADMIN_KEY) === '1', () => false);
