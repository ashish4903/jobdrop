import { useMemo } from 'react';
import Link from './Link.jsx';
import JobCard from './JobCard.jsx';
import EmptyArt from './EmptyArt.jsx';
import { useJobs } from '../lib/useJobs.js';
import { removeSaved, useSaved } from '../lib/saved.js';
import { isOpen } from '../lib/jobs.js';

export default function Saved() {
  const ids = useSaved();
  const { jobs, error, loading, retry } = useJobs();
  const byId = useMemo(() => new Map((jobs || []).filter(j => isOpen(j)).map(j => [j.id, j])), [jobs]);
  const open = ids.map(id => byId.get(id)).filter(Boolean);
  const gone = jobs ? ids.filter(id => !byId.has(id)) : [];

  let body;
  if (!ids.length) {
    body = (
      <section className="empty card">
        <EmptyArt />
        <h2>No saved jobs yet</h2>
        <p className="muted">Tap the ♡ on any job to keep it here for later. Saved jobs stay on this device only.</p>
        <Link className="button" to="/">Browse jobs</Link>
      </section>
    );
  } else if (loading && !jobs) {
    body = <p className="muted">Loading…</p>;
  } else if (error && !jobs) {
    body = (
      <section className="empty card">
        <h2>Couldn't load jobs</h2>
        <button type="button" className="button" onClick={retry}>Try again</button>
      </section>
    );
  } else {
    body = (
      <>
        {gone.length > 0 && (
          <p className="note">
            {gone.length === 1 ? '1 saved job is' : `${gone.length} saved jobs are`} no longer open.{' '}
            <button type="button" className="link-button" onClick={() => removeSaved(gone)}>Remove</button>
          </p>
        )}
        {open.length > 0
          ? <ul className="job-list">{open.map((job, i) => <JobCard key={job.id} job={job} index={i} />)}</ul>
          : <p className="muted">None of your saved jobs are open any more. <Link to="/">See the latest openings</Link></p>}
      </>
    );
  }

  return (
    <div className="wrap saved-page">
      <header className="page-hero">
        <p className="eyebrow"><span aria-hidden="true">💖</span> Saved on this device</p>
        <h1>Your <span className="glow">saved</span> jobs</h1>
      </header>
      <div className="content">{body}</div>
    </div>
  );
}
