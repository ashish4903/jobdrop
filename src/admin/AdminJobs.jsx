import { useEffect, useMemo, useState } from 'react';
import Link from '../components/Link.jsx';
import { listAllJobs, updateJob, voteCounts } from './adminApi.js';
import { clearJobsCache } from '../lib/useJobs.js';
import { deadlineLabel, isOpen, shareText, whatsappUrl } from '../lib/jobs.js';

const TABS = [
  ['open', 'Open'],
  ['closed', 'Closed'],
  ['expired', 'Expired'],
];

const stateOf = job => (job.status === 'closed' ? 'closed' : isOpen(job) ? 'open' : 'expired');

export default function AdminJobs() {
  const [jobs, setJobs] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('open');
  const [busy, setBusy] = useState('');
  const [votes, setVotes] = useState({});

  useEffect(() => {
    listAllJobs().then(setJobs).catch(e => setError(e.message));
    // Optional extra: the list works without it.
    voteCounts().then(setVotes).catch(() => {});
  }, []);

  const counts = useMemo(() => {
    const c = { open: 0, closed: 0, expired: 0 };
    for (const j of jobs || []) c[stateOf(j)] += 1;
    return c;
  }, [jobs]);

  const toggle = async job => {
    setBusy(job.id);
    try {
      const next = await updateJob(job.id, { status: job.status === 'closed' ? 'published' : 'closed' });
      clearJobsCache();
      setJobs(list => list.map(j => (j.id === job.id ? next : j)));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  };

  const shown = (jobs || []).filter(j => stateOf(j) === tab);

  return (
    <section className="admin">
      <div className="admin-head">
        <h1>Your jobs</h1>
        <Link className="button" to="/admin?new">+ Add job</Link>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="tabs" role="tablist" aria-label="Job status">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
            {label} <span className="badge">{counts[key]}</span>
          </button>
        ))}
      </div>
      {!jobs && !error && <p className="muted">Loading…</p>}
      {jobs && !shown.length && (
        <p className="muted empty-tab">{tab === 'open' ? 'No open jobs. Add your first one.' : `No ${tab} jobs.`}</p>
      )}
      <ul className="admin-list">
        {shown.map(job => {
          const url = `${window.location.origin}/job/${job.id}`;
          return (
            <li key={job.id} className="card admin-row">
              <div>
                <p className="admin-title">{job.title}</p>
                <p className="muted small">{job.company}{job.location && ` · ${job.location}`} · {job.status === 'closed' ? 'Closed' : deadlineLabel(job)}</p>
                {votes[job.id] && (
                  <p className="votes small" aria-label={`${votes[job.id].up} found it helpful, ${votes[job.id].down} did not`}>
                    👍 {votes[job.id].up} · 👎 {votes[job.id].down}
                  </p>
                )}
              </div>
              <div className="row-actions">
                <Link className="button small ghost" to={`/admin?edit=${job.id}`}>Edit</Link>
                {stateOf(job) === 'open' && (
                  <>
                    <Link className="button small ghost" to={`/job/${job.id}`}>View</Link>
                    <a className="button small whatsapp" href={whatsappUrl(shareText(job, url))} target="_blank" rel="noopener noreferrer">Share</a>
                  </>
                )}
                {stateOf(job) !== 'expired' && (
                  <button type="button" className="button small ghost" disabled={busy === job.id} onClick={() => toggle(job)}>
                    {job.status === 'closed' ? 'Reopen' : 'Close'}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
