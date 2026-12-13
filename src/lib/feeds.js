// Company career feeds in Admin: reading a careers-page link, loading a feed through /api/feeds,
// picking suggestions, spotting posted jobs the company took down, and filling the job form.
import { EMPTY_FORM } from './jobForm.js';
import { guessCategory, parseExperience, parseJobType, parseWorkMode } from './parsePost.js';
import { BOARDS, BOARD_NAMES, SLUG, parseBoardLink } from './boards.js';

export { BOARDS, BOARD_NAMES, boardUrl, parseBoardLink } from './boards.js';

const PLACE = /^[a-z][a-z -]{0,29}$/;

/** "India, Pune , remote" -> ['india', 'pune', 'remote'], or null if a keyword has odd characters. */
export function parsePlaces(input) {
  const list = String(input || '').split(',').map(s => s.trim().toLowerCase().replace(/\s+/g, ' ')).filter(Boolean);
  if (list.length > 10 || list.some(p => !PLACE.test(p))) return null;
  return [...new Set(list)];
}

/** Checks a new source before saving: -> { row, errors } */
export function checkSource({ link, ats, slug, company, places }) {
  const errors = {};
  const fromLink = link ? parseBoardLink(link) : null;
  const board = fromLink?.ats || ats;
  const name = fromLink?.slug || String(slug || '').trim();
  if (!BOARDS[board] || !SLUG.test(name)) errors.link = `Paste a link from ${BOARD_NAMES}, or a company careers page and tap Find job board.`;
  const companyName = String(company || '').trim();
  if (!companyName || companyName.length > 80) errors.company = 'Add the company name.';
  const keywords = parsePlaces(places);
  if (!keywords) errors.places = 'Use up to 10 place names, separated by commas (letters only).';
  return { row: { ats: board, slug: name, company: companyName, places: keywords || [] }, errors };
}

/** One source's roles from /api/feeds. -> { company, total, complete, keys, roles } */
export async function loadFeed(source, { fetchImpl = fetch, signal } = {}) {
  const q = new URLSearchParams({ ats: source.ats, slug: source.slug, places: (source.places || []).join(',') });
  const res = await fetchImpl(`/api/feeds?${q}`, { signal });
  let body = null;
  try { body = await res.json(); } catch { /* handled below */ }
  if (!res.ok || !body || !Array.isArray(body.roles)) throw new Error(body?.error || `The feed answered ${res.status}.`);
  return body;
}

/** The job boards behind a company's careers page, from /api/detect. -> { boards: [{ ats, slug }], system } */
export async function detectBoard(link, { fetchImpl = fetch, signal } = {}) {
  const res = await fetchImpl(`/api/detect?${new URLSearchParams({ url: String(link || '').trim() })}`, { signal });
  let body = null;
  try { body = await res.json(); } catch { /* handled below */ }
  if (!res.ok || !body || !Array.isArray(body.boards)) throw new Error(body?.error || `The page check answered ${res.status}.`);
  return body;
}

const prefixOf = source => `${source.ats}:${source.slug}:`;

/**
 * New roles to review: from feeds that loaded, minus roles already posted (any status) or skipped.
 * results: [{ source, data }] for feeds that loaded. -> [{ ...role, source }] newest first.
 */
export function suggestions(results, { postedKeys = [], skipped = [] } = {}) {
  const hide = new Set([...postedKeys, ...skipped]);
  const seen = new Set();
  const out = [];
  for (const { source, data } of results) {
    for (const role of data?.roles || []) {
      if (hide.has(role.key) || seen.has(role.key) || !role.key.startsWith(prefixOf(source))) continue;
      seen.add(role.key);
      out.push({ ...role, company: role.company || source.company, source });
    }
  }
  return out.sort((a, b) => String(b.posted).localeCompare(String(a.posted)));
}

/**
 * A company's roles as the automatic runs saved them (feed_roles rows), in the shape loadFeed answers
 * with. Roles missing from the last complete run are left out of `keys`, so they count as taken down;
 * posted jobs the runs have never seen count as still listed.
 */
export function storedFeed(source, rows, postedKeys = []) {
  const mine = rows.filter(r => r.source_id === source.id);
  const listed = mine.filter(r => r.missed === 0);
  const known = new Set(mine.map(r => r.feed_key));
  const prefix = prefixOf(source);
  return {
    stored: true,
    company: '',
    total: source.last_total ?? 0,
    complete: Boolean(source.last_complete),
    keys: [...listed.map(r => r.feed_key), ...postedKeys.filter(k => k?.startsWith(prefix) && !known.has(k))],
    roles: listed.map(r => ({
      key: r.feed_key, title: r.title, company: r.company, location: r.location, remote: r.remote, type: r.type,
      url: r.url, apply_url: r.apply_url || r.url, posted: r.posted || '', description: '', method: r.method,
    })),
  };
}

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function timeAgo(when, now = new Date()) {
  const mins = Math.max(0, Math.round((now - new Date(when)) / 60000));
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 36) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

/**
 * Open jobs posted from a feed whose role is no longer on the company's board.
 * Only feeds that loaded completely count, so a failed or partial feed never suggests a close.
 */
export function takenDown(openJobs, results) {
  const loaded = results.filter(r => r.data?.complete && Array.isArray(r.data.keys));
  return openJobs.filter(job => {
    if (!job.feed_key) return false;
    const feed = loaded.find(r => job.feed_key.startsWith(prefixOf(r.source)));
    return Boolean(feed) && !feed.data.keys.includes(job.feed_key);
  });
}

/** The job form, filled in from a feed role. The admin checks it before publishing. */
export function formFromRole(role) {
  const type = String(role.type || '').replace(/([a-z])([A-Z])/g, '$1 $2'); // Ashby sends "PartTime"
  const all = `${role.title}\n${type}\n${role.description || ''}`;
  const where = `${role.location || ''}${role.remote ? '\nremote' : ''}`;
  return {
    ...EMPTY_FORM,
    title: role.title || '',
    company: role.company || '',
    location: role.location || '',
    job_type: parseJobType(`${role.title}\n${type}`) || EMPTY_FORM.job_type,
    work_mode: parseWorkMode(where) || EMPTY_FORM.work_mode,
    experience: parseExperience(all) || EMPTY_FORM.experience,
    category: guessCategory(role.title || '', role.description || '') || EMPTY_FORM.category,
    apply_url: role.apply_url || role.url || '',
    description: role.description || '',
  };
}

// The role to publish travels to the job form in sessionStorage, not in the address bar.
const ROLE_KEY = 'jobdrop:feed-role';

export function stashRole(role) {
  try { sessionStorage.setItem(ROLE_KEY, JSON.stringify(role)); } catch { /* the form then says it can't find the role */ }
}

export function peekRole(key) {
  try {
    const role = JSON.parse(sessionStorage.getItem(ROLE_KEY));
    return role && role.key === key && typeof role.title === 'string' ? role : null;
  } catch {
    return null;
  }
}

export function clearRole() {
  try { sessionStorage.removeItem(ROLE_KEY); } catch { /* nothing to clear */ }
}
