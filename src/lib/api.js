// Reads open jobs from Supabase's REST API with the public key.
// Plain fetch keeps the public pages small; row-level security decides what is visible.
import { supabaseConfig } from './config.js';
import { today } from './jobs.js';

export const JOB_FIELDS = [
  'id', 'title', 'company', 'location', 'job_type', 'work_mode', 'experience', 'category', 'skills',
  'description', 'apply_url', 'apply_email', 'source_url', 'poster_path', 'last_date', 'expires_on',
  'status', 'created_at', 'shared_by',
].join(',');

const MAX_JOBS = 500;

// The list leaves out descriptions (job pages load them), which keeps every visit small.
export const LIST_FIELDS = JOB_FIELDS.split(',').filter(f => f !== 'description').join(',');

function request(path, { fetchImpl = fetch, signal, config = supabaseConfig, method = 'GET', body, name = 'jobs' } = {}) {
  if (!config.url || !config.anonKey) return Promise.reject(new Error('not_configured'));
  const headers = { apikey: config.anonKey, Accept: 'application/json' };
  if (body !== undefined) Object.assign(headers, { 'Content-Type': 'application/json', Prefer: 'return=minimal' });
  return fetchImpl(`${config.url}/rest/v1/${path}`, {
    method, signal, headers, body: body === undefined ? undefined : JSON.stringify(body),
  }).then(async res => {
    if (!res.ok) throw new Error(`${name}_${res.status}`);
    return body === undefined ? res.json() : null;
  });
}

/**
 * All open jobs, newest first, without descriptions.
 * Visitors get them from /api/jobs, which Vercel caches for 2 minutes so the database
 * answers about once every 2 minutes instead of once per visit. The admin's device and
 * the dev server (which has no /api) read the database directly, so changes show at once.
 */
export function fetchOpenJobs(opts = {}) {
  const { direct = import.meta.env.DEV, fetchImpl = fetch, signal } = opts;
  if (!direct) {
    return fetchImpl('/api/jobs', { signal, headers: { Accept: 'application/json' } }).then(res => {
      if (!res.ok) throw new Error(`jobs_${res.status}`);
      return res.json();
    });
  }
  const q = new URLSearchParams({
    select: LIST_FIELDS,
    status: 'eq.published',
    expires_on: `gte.${opts.on || today()}`,
    order: 'created_at.desc',
    limit: String(MAX_JOBS),
  });
  return request(`jobs?${q}`, opts);
}

/** One job by id, or null if it doesn't exist or is no longer open. */
export function fetchJob(id, opts = {}) {
  const q = new URLSearchParams({ select: JOB_FIELDS, id: `eq.${id}`, limit: '1' });
  return request(`jobs?${q}`, opts).then(rows => rows[0] ?? null);
}

export function posterUrl(path, config = supabaseConfig) {
  if (!path || !config.url) return '';
  return `${config.url}/storage/v1/object/public/posters/${path.split('/').map(encodeURIComponent).join('/')}`;
}

export const STORY_FIELDS = 'id,first_name,role,story,created_at';

/** Approved success stories, newest first. */
export function fetchStories(opts = {}) {
  const q = new URLSearchParams({ select: STORY_FIELDS, status: 'eq.approved', order: 'created_at.desc', limit: String(opts.limit || 12) });
  return request(`stories?${q}`, { ...opts, name: 'stories' });
}

/** Sends a story for review. Only these four fields are accepted by the database. */
export function submitStory({ first_name, role, story, consent }, opts = {}) {
  return request('stories', { ...opts, method: 'POST', body: { first_name, role, story, consent }, name: 'story' });
}

/** Sends a shared job for the admin to review. Only these four fields are accepted. */
export function submitJob({ url, note, first_name, credit }, opts = {}) {
  return request('submissions', { ...opts, method: 'POST', body: { url, note, first_name, credit }, name: 'share' });
}

/** An open job that already uses this link (as apply link or original post), or null. */
export function findOpenJobByLink(url, opts = {}) {
  const q = new URLSearchParams({
    select: 'id,title,company',
    or: `(apply_url.eq.${JSON.stringify(url)},source_url.eq.${JSON.stringify(url)})`,
    status: 'eq.published',
    expires_on: `gte.${opts.on || today()}`,
    limit: '1',
  });
  return request(`jobs?${q}`, opts).then(rows => rows[0] ?? null);
}

/** Sends feedback. Only these five fields are accepted by the database. */
export function submitFeedback({ rating, kind, message, contact, page }, opts = {}) {
  return request('feedback', { ...opts, method: 'POST', body: { rating, kind, message, contact, page }, name: 'feedback' });
}

/** "Was this job helpful?": anonymous, only the job and the answer are sent. */
export function sendVote(job_id, helpful, opts = {}) {
  return request('job_votes', { ...opts, method: 'POST', body: { job_id, helpful: helpful === true }, name: 'vote' });
}
