// Free-tier numbers for the admin's usage panel, and which jobs are old enough to clean up.

export const FREE_DB_BYTES = 500 * 1024 * 1024; // Supabase free plan: 500 MB database
export const FREE_STORAGE_BYTES = 1024 * 1024 * 1024; // and 1 GB of file storage
export const OLD_AFTER_DAYS = 60;

export function formatBytes(n) {
  const v = Number(n) || 0;
  if (v < 1024) return `${v} B`;
  if (v < 1024 ** 2) return `${(v / 1024).toFixed(0)} KB`;
  if (v < 1024 ** 3) return `${(v / 1024 ** 2).toFixed(1)} MB`;
  return `${(v / 1024 ** 3).toFixed(2)} GB`;
}

export const percent = (used, limit) => Math.min(100, Math.round((Number(used) / limit) * 1000) / 10);

const minusDays = (ymd, days) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
};

/** Jobs closed, or past their last date, more than 60 days ago: safe to delete. */
export function oldJobs(jobs, today) {
  const cutoff = minusDays(today, OLD_AFTER_DAYS);
  return (jobs || []).filter(j =>
    (j.expires_on && j.expires_on < cutoff)
    || (j.status === 'closed' && String(j.updated_at || j.created_at || '').slice(0, 10) < cutoff));
}
