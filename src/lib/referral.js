// "Help a friend find work too": after someone taps Apply and comes back to the tab,
// offer to share JobDrop. Shown at most once a week. Everything stays in this browser:
// no ids, no referral codes and nothing sent anywhere.
import { SITE_NAME } from './config.js';

const APPLIED = 'jobdrop:applied';
const SHOWN = 'jobdrop:refer-shown';
export const PROMPT_EVERY_DAYS = 7;

const DAY = 24 * 60 * 60 * 1000;
const ymd = d => d.toISOString().slice(0, 10);

function read(store, key) {
  try { return store.getItem(key); } catch { return null; }
}
function write(store, key, value) {
  try { value === null ? store.removeItem(key) : store.setItem(key, value); } catch { /* storage off */ }
}

/** Called when the Apply button is tapped. */
export function markApplied() {
  write(sessionStorage, APPLIED, '1');
}

/** True when the visitor tapped Apply and hasn't seen the prompt in the last week. */
export function shouldPrompt(now = new Date()) {
  if (read(sessionStorage, APPLIED) !== '1') return false;
  const last = read(localStorage, SHOWN);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(last || '')) return true;
  const since = Date.parse(ymd(now)) - Date.parse(last);
  return !(since >= 0 && since < PROMPT_EVERY_DAYS * DAY);
}

/** Records that the prompt was shown (the date only) and clears the Apply flag. */
export function markPrompted(now = new Date()) {
  write(localStorage, SHOWN, ymd(now));
  write(sessionStorage, APPLIED, null);
}

export function siteShareText(origin) {
  return `I've been finding job openings on ${SITE_NAME}: hand-picked, free, no sign-up. Have a look: ${origin}`;
}
