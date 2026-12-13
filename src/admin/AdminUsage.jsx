import { useEffect, useState } from 'react';
import { deleteJob, listAllJobs, usage as loadUsage } from './adminApi.js';
import { clearJobsCache } from '../lib/useJobs.js';
import { today } from '../lib/jobs.js';
import { FREE_DB_BYTES, FREE_STORAGE_BYTES, OLD_AFTER_DAYS, formatBytes, oldJobs, percent } from '../lib/usage.js';

function Meter({ label, used, limit }) {
  const p = percent(used, limit);
  return (
    <div className="meter">
      <div className="meter-head">
        <span>{label}</span>
        <span className="muted small">{formatBytes(used)} of {formatBytes(limit)} · {p}%</span>
      </div>
      <div className="meter-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={p}>
        <div className={p >= 80 ? 'meter-fill hot' : 'meter-fill'} style={{ width: `${Math.max(p, 1)}%` }} />
      </div>
    </div>
  );
}

// Free-tier usage at a glance, and a one-tap clean-up of jobs that ended long ago.
export default function AdminUsage() {
  const [u, setU] = useState(undefined); // undefined while loading, null if the SQL hasn't been run
  const [old, setOld] = useState(null);
  const [error, setError] = useState('');
  const [cleaning, setCleaning] = useState(null); // { done, total }

  const refresh = () => {
    loadUsage().then(setU).catch(e => setError(e.message));
    listAllJobs().then(jobs => setOld(oldJobs(jobs, today()))).catch(e => setError(e.message));
  };
  useEffect(refresh, []);

  const clean = async () => {
    if (!window.confirm(`Delete ${old.length} old ${old.length === 1 ? 'job' : 'jobs'} and their posters? This can't be undone.`)) return;
    setCleaning({ done: 0, total: old.length });
    try {
      for (const [i, job] of old.entries()) {
        await deleteJob(job);
        setCleaning({ done: i + 1, total: old.length });
      }
      clearJobsCache();
    } catch (e) {
      setError(e.message);
    } finally {
      setCleaning(null);
      refresh();
    }
  };

  return (
    <section className="admin admin-usage">
      <div className="admin-head"><h2>Usage &amp; clean-up</h2></div>
      {error && <p className="form-error" role="alert">Couldn't load usage: {error}</p>}
      {u === undefined && !error && <p className="muted">Loading…</p>}
      {u === null && <p className="muted small">Usage figures appear once the latest <code>supabase/schema.sql</code> has been run.</p>}
      {u && (
        <div className="card usage-card">
          <Meter label="Database" used={u.db_bytes} limit={FREE_DB_BYTES} />
          <Meter label="Posters" used={u.poster_bytes} limit={FREE_STORAGE_BYTES} />
          <ul className="usage-counts">
            <li><strong>{u.jobs_open}</strong> open</li>
            <li><strong>{u.jobs_closed}</strong> closed</li>
            <li><strong>{u.jobs_expired}</strong> expired</li>
            <li><strong>{u.posters}</strong> posters</li>
            <li><strong>{u.shares}</strong> shared</li>
            <li><strong>{u.feedback}</strong> feedback</li>
            <li><strong>{u.stories}</strong> stories</li>
            <li><strong>{u.votes}</strong> votes</li>
          </ul>
          <p className="muted small">
            Free plan: 500 MB database and 1 GB for posters. Visitors get the job list from a 2-minute
            cache, which keeps database traffic low.
          </p>
        </div>
      )}
      {old && (
        <div className="card usage-card">
          <p className="admin-title">Old jobs</p>
          {old.length === 0
            ? <p className="muted small">Nothing to clean up. Jobs that ended more than {OLD_AFTER_DAYS} days ago show up here.</p>
            : (
              <>
                <p className="muted small">
                  {old.length} {old.length === 1 ? 'job' : 'jobs'} closed or past the last date more than {OLD_AFTER_DAYS} days ago.
                  Deleting them frees space and removes their posters.
                </p>
                <button type="button" className="button small danger" onClick={clean} disabled={Boolean(cleaning)}>
                  {cleaning ? `Deleting ${cleaning.done}/${cleaning.total}…` : `Delete ${old.length} old ${old.length === 1 ? 'job' : 'jobs'}`}
                </button>
              </>
            )}
        </div>
      )}
    </section>
  );
}
