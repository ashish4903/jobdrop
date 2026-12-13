// Reads from Supabase's REST API on the server with the public key.
// Row-level security applies exactly as in the browser.
const FIELDS = 'id,title,company,location,job_type,work_mode,experience,category,skills,description,last_date,expires_on,status,created_at,updated_at';

// The public job list: every field except the description, which job pages load on their own.
export const LIST_FIELDS = [
  'id', 'title', 'company', 'location', 'job_type', 'work_mode', 'experience', 'category', 'skills',
  'apply_url', 'apply_email', 'source_url', 'poster_path', 'last_date', 'expires_on', 'status', 'created_at', 'shared_by',
].join(',');

export function config(env = process.env) {
  return { url: env.VITE_SUPABASE_URL || '', key: env.VITE_SUPABASE_ANON_KEY || '' };
}

async function get(path, { cfg = config(), fetchImpl = fetch } = {}) {
  if (!cfg.url || !cfg.key) throw new Error('not_configured');
  const res = await fetchImpl(`${cfg.url}/rest/v1/${path}`, { headers: { apikey: cfg.key, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`supabase_${res.status}`);
  return res.json();
}

export async function getJob(id, opts) {
  const rows = await get(`jobs?select=${FIELDS}&id=eq.${id}&limit=1`, opts);
  return rows[0] ?? null;
}

/** Open jobs for the list, newest first, without descriptions. */
export function listOpenJobs(today, opts) {
  return get(`jobs?select=${LIST_FIELDS}&status=eq.published&expires_on=gte.${today}&order=created_at.desc&limit=500`, opts);
}

export function openJobs(today, opts) {
  return get(`jobs?select=id,created_at,updated_at&status=eq.published&expires_on=gte.${today}&order=created_at.desc&limit=5000`, opts);
}
