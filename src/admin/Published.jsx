import { useEffect, useState } from 'react';
import Link from '../components/Link.jsx';
import ShareButtons from '../components/ShareButtons.jsx';
import { getJob } from './adminApi.js';

export default function Published({ id }) {
  const [job, setJob] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getJob(id).then(setJob).catch(e => setError(e.message));
  }, [id]);

  if (error) return <p className="form-error">{error}</p>;
  if (!job) return <p className="muted">Loading…</p>;

  return (
    <section className="card narrow published">
      <p className="tick" aria-hidden="true">✓</p>
      <h1>Published</h1>
      <p><strong>{job.title}</strong> at {job.company} is live.</p>
      <p className="muted small">Visitors see it in the job list within about 2 minutes. Its own link works right away.</p>
      <h2>Share it</h2>
      <ShareButtons job={job} url={`${window.location.origin}/job/${job.id}`} />
      <div className="form-actions">
        <Link className="button" to="/admin?new">Add another job</Link>
        <Link className="button ghost" to={`/job/${job.id}`}>View job</Link>
        <Link className="button ghost" to="/admin">Your jobs</Link>
      </div>
    </section>
  );
}
