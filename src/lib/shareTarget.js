// "Share to JobDrop" from another app (the installed app's share target, see public/manifest.webmanifest).
// Android opens /share?title=…&text=…&url=…; apps fill these differently (LinkedIn usually sends a
// line of text with the post's link at the end), so the link is looked for in both.
import { NOTE_MAX, cleanLink } from './submissions.js';

const STASH_KEY = 'jobdrop:shared';
const FIELD_MAX = 5000;
const LINKS = /https?:\/\/\S+/gi;

const field = (query, key) => String(query.get(key) || '').slice(0, FIELD_MAX).trim();

/** -> { url, note } from the share query, or null if nothing usable was shared. */
export function readShared(query) {
  const title = field(query, 'title');
  const text = field(query, 'text');
  const given = field(query, 'url');
  // Apps add the shared post's own link last ("…text… https://www.linkedin.com/posts/…").
  const last = text.match(LINKS)?.at(-1) || '';
  const inText = last.replace(/[).,!?]+$/, '');
  const fromText = !cleanLink(given) && cleanLink(inText);
  const url = cleanLink(given) || fromText;
  // The link used as the post's link isn't repeated in the note; any other links stay.
  const at = fromText ? text.lastIndexOf(inText) : -1;
  const rest = at >= 0 ? text.slice(0, at) + text.slice(at + inText.length) : text;
  const note = [title, rest]
    .map(s => s.replace(/[ \t]+/g, ' ').trim())
    .filter((s, i, all) => s && all.indexOf(s) === i)
    .join('\n')
    .slice(0, NOTE_MAX);
  return url || note ? { url, note } : null;
}

/** True when the URL came from a share (so the page should use it). */
export const hasShareParams = query => ['title', 'text', 'url'].some(k => query.has(k));

// The admin's form reads the shared post from sessionStorage, so it never sits in the address bar or history.
export function stashShared(data) {
  try { sessionStorage.setItem(STASH_KEY, JSON.stringify(data)); } catch { /* private mode: the form just starts empty */ }
}

export function peekShared() {
  try {
    const data = JSON.parse(sessionStorage.getItem(STASH_KEY));
    if (!data || typeof data.url !== 'string' || typeof data.note !== 'string') return null;
    return { url: cleanLink(data.url), note: data.note.slice(0, NOTE_MAX) };
  } catch {
    return null;
  }
}

export function clearShared() {
  try { sessionStorage.removeItem(STASH_KEY); } catch { /* nothing to clear */ }
}
