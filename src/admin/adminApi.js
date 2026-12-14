// Everything the admin reads and writes. Row-level security on the server
// decides what is allowed; these calls only work for a signed-in admin.
import { supabase } from './supabase.js';
import { JOB_FIELDS } from '../lib/api.js';

const fail = error => {
  if (error) throw new Error(error.message || 'Request failed');
};

export async function isAdmin() {
  const { data, error } = await supabase().rpc('is_admin');
  fail(error);
  return data === true;
}

/** Every job (open, closed and expired), newest first. */
export async function listAllJobs() {
  const { data, error } = await supabase().from('jobs').select(`${JOB_FIELDS},updated_at`).order('created_at', { ascending: false }).limit(1000);
  fail(error);
  return data;
}

export async function getJob(id) {
  const { data, error } = await supabase().from('jobs').select(JOB_FIELDS).eq('id', id).maybeSingle();
  fail(error);
  return data;
}

export async function createJob(row) {
  const { data, error } = await supabase().from('jobs').insert(row).select(JOB_FIELDS).single();
  fail(error);
  return data;
}

export async function updateJob(id, row) {
  const { data, error } = await supabase().from('jobs').update(row).eq('id', id).select(JOB_FIELDS).single();
  fail(error);
  return data;
}

export async function deleteJob(job) {
  const { error } = await supabase().from('jobs').delete().eq('id', job.id);
  fail(error);
  if (job.poster_path) await removePoster(job.poster_path).catch(() => {});
}

/** Jobs that already use this apply link or original post (excluding the one being edited). */
export async function findDuplicates({ apply_url, source_url }, exceptId) {
  const ors = [];
  if (apply_url) ors.push(`apply_url.eq.${JSON.stringify(apply_url)}`);
  if (source_url) ors.push(`source_url.eq.${JSON.stringify(source_url)}`);
  if (!ors.length) return [];
  let q = supabase().from('jobs').select('id,title,company,status,expires_on').or(ors.join(',')).limit(5);
  if (exceptId) q = q.neq('id', exceptId);
  const { data, error } = await q;
  fail(error);
  return data;
}

export async function uploadPoster(blob) {
  const now = new Date();
  const path = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${crypto.randomUUID()}.webp`;
  const { error } = await supabase().storage.from('posters').upload(path, blob, {
    contentType: 'image/webp', cacheControl: '31536000', upsert: false,
  });
  fail(error);
  return path;
}

export async function removePoster(path) {
  const { error } = await supabase().storage.from('posters').remove([path]);
  fail(error);
}

// ---------- Success stories ----------
const STORY_ADMIN_FIELDS = 'id,first_name,role,story,status,created_at';

/** Pending stories first, then approved; newest first within each. */
export async function listStories() {
  const { data, error } = await supabase().from('stories').select(STORY_ADMIN_FIELDS)
    .order('status', { ascending: false }).order('created_at', { ascending: false }).limit(200);
  fail(error);
  return data;
}

export async function setStoryStatus(id, status) {
  const { data, error } = await supabase().from('stories').update({ status }).eq('id', id).select(STORY_ADMIN_FIELDS).single();
  fail(error);
  return data;
}

export async function deleteStory(id) {
  const { error } = await supabase().from('stories').delete().eq('id', id);
  fail(error);
}

// ---------- Jobs shared by visitors ----------
const SHARE_FIELDS = 'id,url,note,first_name,credit,created_at';

/** Shared jobs waiting for review, oldest first (first come, first checked). */
export async function listSubmissions() {
  const { data, error } = await supabase().from('submissions').select(SHARE_FIELDS).order('created_at', { ascending: true }).limit(100);
  fail(error);
  return data;
}

export async function getSubmission(id) {
  const { data, error } = await supabase().from('submissions').select(SHARE_FIELDS).eq('id', id).maybeSingle();
  fail(error);
  return data;
}

export async function deleteSubmission(id) {
  const { error } = await supabase().from('submissions').delete().eq('id', id);
  fail(error);
}

// ---------- Feedback and helpful votes ----------
const FEEDBACK_FIELDS = 'id,rating,kind,message,contact,page,created_at';

export async function listFeedback() {
  const { data, error } = await supabase().from('feedback').select(FEEDBACK_FIELDS).order('created_at', { ascending: false }).limit(200);
  fail(error);
  return data;
}

/** Deletes the message and any contact details with it. */
export async function deleteFeedback(id) {
  const { error } = await supabase().from('feedback').delete().eq('id', id);
  fail(error);
}

/** { [jobId]: { up, down } } */
export async function voteCounts() {
  const { data, error } = await supabase().rpc('job_vote_counts');
  fail(error);
  return Object.fromEntries((data || []).map(r => [r.job_id, { up: Number(r.up), down: Number(r.down) }]));
}

/** Sizes and counts for the usage panel (admin-only on the server). */
export async function usage() {
  const { data, error } = await supabase().rpc('admin_usage');
  fail(error);
  return data;
}

// ---------- Company career feeds ----------
const SOURCE_FIELDS = 'id,ats,slug,url,company,places,active,created_at,auto_publish,auto_publish_since,'
  + 'last_run_at,last_ok,last_complete,last_count,last_total,last_error';
// Roles saved by the automatic runs, without descriptions (loaded one at a time when publishing).
const FEED_ROLE_FIELDS = 'feed_key,source_id,title,company,location,remote,type,url,apply_url,posted,method,missed';

export async function listFeedRoles() {
  const { data, error } = await supabase().from('feed_roles').select(FEED_ROLE_FIELDS).limit(5000);
  fail(error);
  return data;
}

export async function feedRoleDescription(feedKey) {
  const { data, error } = await supabase().from('feed_roles').select('description').eq('feed_key', feedKey).maybeSingle();
  fail(error);
  return data?.description || '';
}

export async function setAutoPublish(id, autoPublish) {
  const { data, error } = await supabase().from('sources').update({ auto_publish: autoPublish }).eq('id', id)
    .select(SOURCE_FIELDS).single();
  fail(error);
  return data;
}

export async function listSources() {
  const { data, error } = await supabase().from('sources').select(SOURCE_FIELDS).order('company').limit(100);
  fail(error);
  return data;
}

export async function addSource(row) {
  const { data, error } = await supabase().from('sources').insert(row).select(SOURCE_FIELDS).single();
  if (error?.code === '23505') throw new Error('That company is already in your list.');
  fail(error);
  return data;
}

export async function setSourceActive(id, active) {
  const { data, error } = await supabase().from('sources').update({ active }).eq('id', id).select(SOURCE_FIELDS).single();
  fail(error);
  return data;
}

export async function removeSource(id) {
  const { error } = await supabase().from('sources').delete().eq('id', id);
  fail(error);
}

export async function listSkips() {
  const { data, error } = await supabase().from('feed_skips').select('feed_key').limit(5000);
  fail(error);
  return data.map(r => r.feed_key);
}

export async function skipRole(feedKey) {
  const { error } = await supabase().from('feed_skips').insert({ feed_key: feedKey });
  if (error && error.code !== '23505') fail(error); // already skipped is fine
}

/** Every job published from a feed (any status), to hide posted roles and spot removed ones. */
export async function listFeedJobs() {
  const { data, error } = await supabase().from('jobs').select('id,title,company,status,expires_on,feed_key')
    .not('feed_key', 'is', null).limit(5000);
  fail(error);
  return data;
}

export async function closeJob(id) {
  const { error } = await supabase().from('jobs').update({ status: 'closed' }).eq('id', id);
  fail(error);
}
