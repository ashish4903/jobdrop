// Reads open jobs from Supabase's REST API with the public key.
// Plain fetch keeps the public pages small; row-level security decides what is visible.
import { supabaseConfig } from './config.js';
import { today } from './jobs.js';

export const JOB_FIELDS = [
  'id', 'title', 'company', 'location', 'job_type', 'work_mode', 'experience', 'category', 'skills',
  'description', 'apply_url', 'apply_email', 'source_url', 'poster_path', 'last_date', 'expires_on',
  'status', 'created_at',
].join(',');

const MAX_JOBS = 500;

function request(path, { fetchImpl = fetch, signal, config = supabaseConfig } = {}) {
  if (!config.url || !config.anonKey) return Promise.reject(new Error('not_configured'));
  return fetchImpl(`${config.url}/rest/v1/${path}`, {
    signal,
    headers: { apikey: config.anonKey, Accept: 'application/json' },
  }).then(async res => {
    if (!res.ok) throw new Error(`jobs_${res.status}`);
    return res.json();
  });
}

/** All open jobs, newest first. */
export function fetchOpenJobs(opts = {}) {
  const q = new URLSearchParams({
    select: JOB_FIELDS,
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
