// Feedback form checks (mirroring supabase/schema.sql) and the "Was this helpful?" memory.
import { useSyncExternalStore } from 'react';

export const MESSAGE_MAX = 2000;

export const KINDS = {
  idea: ['💡', 'Idea'],
  problem: ['🐞', 'Problem'],
  praise: ['💛', 'Praise'],
  other: ['💬', 'Other'],
};

export const RATINGS = [
  [1, '😞', 'Bad'],
  [2, '🙁', 'Poor'],
  [3, '😐', 'Okay'],
  [4, '🙂', 'Good'],
  [5, '😍', 'Love it'],
];

export const EMPTY_FEEDBACK = { rating: null, kind: 'other', message: '', contact: '' };

const EMAIL = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i;
const PHONE = /^\+?[0-9 ()-]+$/;

/** An email address or a phone number (10–15 digits), tidied; '' if it's neither. */
export function cleanContact(value) {
  const v = String(value || '').trim().replace(/\s+/g, ' ');
  if (!v || v.length > 254) return '';
  if (EMAIL.test(v)) return v;
  const digits = v.replace(/\D/g, '');
  if (PHONE.test(v) && digits.length >= 10 && digits.length <= 15) return v;
  return '';
}

/** A same-site path such as "/job/<id>", or null. */
export function cleanPage(value) {
  const v = String(value || '');
  return /^\/(?!\/)[^\s]{0,199}$/.test(v) ? v : null;
}

/** -> { row, errors } */
export function checkFeedback(form, page = null) {
  const errors = {};
  const message = String(form.message || '').trim();
  const rawContact = String(form.contact || '').trim();
  const contact = cleanContact(rawContact);

  if (message.length < 5) errors.message = 'Tell us a little more (at least 5 characters).';
  else if (message.length > MESSAGE_MAX) errors.message = `Please keep it under ${MESSAGE_MAX.toLocaleString('en-IN')} characters.`;
  if (rawContact && !contact) errors.contact = 'Enter an email address or a phone number with country or area code.';

  const rating = RATINGS.some(([n]) => n === form.rating) ? form.rating : null;
  const kind = KINDS[form.kind] ? form.kind : 'other';

  return { row: { rating, kind, message, contact: contact || null, page: cleanPage(page) }, errors };
}

// ---------- One helpful/not-helpful vote per job on this device ----------
const VOTES = 'jobdrop:votes';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const listeners = new Set();

function readVotes() {
  try {
    const parsed = JSON.parse(localStorage.getItem(VOTES) || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter(([id, v]) => UUID.test(id) && typeof v === 'boolean'));
  } catch {
    return {};
  }
}

let snapshot = null;
const getVotes = () => (snapshot ??= readVotes());

/** Remembers this device's vote on a job (job ids and true/false only; the newest 200). */
export function rememberVote(jobId, helpful) {
  const next = Object.fromEntries(Object.entries({ ...getVotes(), [jobId]: helpful }).slice(-200));
  try { localStorage.setItem(VOTES, JSON.stringify(next)); } catch { /* storage off */ }
  snapshot = next;
  listeners.forEach(fn => fn());
}

function subscribe(fn) {
  listeners.add(fn);
  const onStorage = e => { if (e.key === VOTES) { snapshot = null; fn(); } };
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(fn); window.removeEventListener('storage', onStorage); };
}

/** This device's vote on a job: true, false, or undefined. */
export function useVote(jobId) {
  return useSyncExternalStore(subscribe, () => getVotes()[jobId], () => undefined);
}

/** For tests: forget the cached copy. */
export function resetVotesCache() {
  snapshot = null;
}
