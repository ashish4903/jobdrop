import { useEffect } from 'react';
import Link from './Link.jsx';
import Icon from './Icon.jsx';
import LinkedText from './LinkedText.jsx';
import ShareButtons from './ShareButtons.jsx';
import SafetyNote from './SafetyNote.jsx';
import NotFound from './NotFound.jsx';
import { useJob } from '../lib/useJobs.js';
import { posterUrl } from '../lib/api.js';
import { SITE_NAME } from '../lib/config.js';
import {
  CATEGORIES, EXPERIENCE, JOB_TYPES, WORK_MODES, applyLink, deadlineLabel, isOpen, postedLabel, safeUrl,
} from '../lib/jobs.js';

const longDate = ymd => new Date(`${ymd}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export default function JobPage({ id }) {
  const { job, error, loading } = useJob(id);

  useEffect(() => {
    if (job) document.title = `${job.title} at ${job.company} · ${SITE_NAME}`;
  }, [job]);

  if (loading) return <div className="card skeleton tall" aria-busy="true" aria-label="Loading job" />;
  if (error) return <NotFound title="Couldn't load this job" text="Check your connection and try again." />;
  if (!job || !isOpen(job)) {
    return <NotFound title="This job is no longer open" text="It may have been filled or its last date has passed. See the latest openings instead." />;
  }

  const apply = applyLink(job);
  const source = safeUrl(job.source_url);
  const poster = posterUrl(job.poster_path);
  const url = `${window.location.origin}/job/${job.id}`;

  return (
    <article className="job-page">
      <Link to="/" className="back"><Icon name="back" />All jobs</Link>

      <header className="job-head card">
        <h1>{job.title}</h1>
        <p className="company">{job.company}</p>
        <ul className="chips">
          <li>{JOB_TYPES[job.job_type]}</li>
          <li>{EXPERIENCE[job.experience]}</li>
          <li>{WORK_MODES[job.work_mode]}</li>
          <li>{CATEGORIES[job.category]}</li>
        </ul>
        <dl className="job-facts">
          {job.location && <div><dt>Location</dt><dd>{job.location}</dd></div>}
          <div><dt>Posted</dt><dd>{postedLabel(job.created_at)}</dd></div>
          <div>
            <dt>Apply by</dt>
            <dd>{job.last_date ? longDate(job.last_date) : 'Open'} <span className="muted">({deadlineLabel(job)})</span></dd>
          </div>
        </dl>
        {apply && (
          <a className="button apply" href={apply.href} {...(apply.external ? { target: '_blank', rel: 'noopener noreferrer nofollow' } : {})}>
            {apply.label}{apply.external && <Icon name="external" />}
          </a>
        )}
        {job.apply_email && apply?.href.startsWith('mailto:') && <p className="muted small center">{job.apply_email}</p>}
      </header>

      {job.skills?.length > 0 && (
        <section className="card">
          <h2>Skills</h2>
          <ul className="chips">{job.skills.map(s => <li key={s}>{s}</li>)}</ul>
        </section>
      )}

      {job.description && (
        <section className="card">
          <h2>About the role</h2>
          <p className="description"><LinkedText text={job.description} /></p>
        </section>
      )}

      {poster && (
        <section className="card">
          <h2>Hiring poster</h2>
          <img className="poster" src={poster} alt={`Hiring poster from ${job.company}`} loading="lazy" />
        </section>
      )}

      <section className="card">
        <h2>Share this job</h2>
        <ShareButtons job={job} url={url} />
        {source && (
          <p className="small source">
            <a href={source} target="_blank" rel="noopener noreferrer nofollow">View the original post<Icon name="external" size={14} /></a>
          </p>
        )}
      </section>

      <SafetyNote />
    </article>
  );
}
