import { useEffect, useState } from 'react';
import Link from './Link.jsx';
import Icon from './Icon.jsx';
import Avatar from './Avatar.jsx';
import LinkedText from './LinkedText.jsx';
import ShareButtons from './ShareButtons.jsx';
import SafetyNote from './SafetyNote.jsx';
import NotFound from './NotFound.jsx';
import JobCard from './JobCard.jsx';
import SaveButton from './SaveButton.jsx';
import HelpfulVote from './HelpfulVote.jsx';
import ReferPrompt from './ReferPrompt.jsx';
import { markApplied, markPrompted, shouldPrompt } from '../lib/referral.js';
import { useJob, useJobs } from '../lib/useJobs.js';
import { posterUrl } from '../lib/api.js';
import { SITE_NAME } from '../lib/config.js';
import { CATEGORY_EMOJI, isNew } from '../lib/brand.js';
import {
  CATEGORIES, EXPERIENCE, JOB_TYPES, WORK_MODES, applyLink, daysLeft, deadlineLabel, isOpen, postedLabel,
  safeUrl, shareText, similarJobs, whatsappUrl,
} from '../lib/jobs.js';

const shortDate = ymd => new Date(`${ymd}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function Fact({ icon, label, children }) {
  return (
    <div className="fact">
      <span className="fact-icon"><Icon name={icon} size={18} /></span>
      <div><dt>{label}</dt><dd>{children}</dd></div>
    </div>
  );
}

function ApplyButton({ apply, className = '' }) {
  if (!apply) return null;
  const ext = apply.external ? { target: '_blank', rel: 'noopener noreferrer nofollow' } : {};
  return (
    <a className={`button apply ${className}`} href={apply.href} {...ext} onClick={markApplied}>
      {apply.label}<Icon name={apply.external ? 'external' : 'arrow'} />
    </a>
  );
}

export default function JobPage({ id }) {
  const { job, error, loading } = useJob(id);
  const { jobs: all } = useJobs();
  const [refer, setRefer] = useState(false);

  // Back from applying (the company site opens in a new tab): offer to share JobDrop.
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === 'visible' && shouldPrompt()) {
        markPrompted();
        setRefer(true);
      }
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, []);

  useEffect(() => {
    if (job) document.title = `${job.title} at ${job.company} · ${SITE_NAME}`;
  }, [job]);

  if (loading) {
    return <div className="wrap"><div className="job-hero card skeleton tall" aria-busy="true" aria-label="Loading job" /></div>;
  }
  if (error) return <div className="wrap"><NotFound title="Couldn't load this job" text="Check your connection and try again." /></div>;
  if (!job || !isOpen(job)) {
    return (
      <div className="wrap">
        <NotFound title="This job is no longer open" text="It may have been filled or its last date has passed. See the latest openings instead." />
      </div>
    );
  }

  const apply = applyLink(job);
  const source = safeUrl(job.source_url);
  const poster = posterUrl(job.poster_path);
  const url = `${window.location.origin}/job/${job.id}`;
  const soon = daysLeft(job) <= 3;
  const similar = similarJobs(job, (all || []).filter(j => isOpen(j)));

  return (
    <article className="job-page wrap">
      <Link to="/" className="back"><Icon name="back" />All jobs</Link>
      <div className="job-layout">

      <header className="job-hero card">
        <div className="job-hero-top">
          <Avatar name={job.company} size="lg" />
          <div className="job-hero-head">
            {isNew(job) && <span className="badge-new">New</span>}
            <h1>{job.title}</h1>
            <p className="company">{job.company}</p>
            {job.shared_by && <p className="shared-by"><span aria-hidden="true">🙌</span> Shared by {job.shared_by}</p>}
          </div>
          <SaveButton job={job} />
        </div>
        <ul className="tags">
          <li><span aria-hidden="true">{CATEGORY_EMOJI[job.category]}</span> {CATEGORIES[job.category]}</li>
          <li>{JOB_TYPES[job.job_type]}</li>
          <li>{WORK_MODES[job.work_mode]}</li>
        </ul>
        <dl className="facts-grid">
          {job.location && <Fact icon="pin" label="Location">{job.location}</Fact>}
          <Fact icon="graduation" label="Experience">{EXPERIENCE[job.experience]}</Fact>
          <Fact icon="calendar" label="Apply by">{job.last_date ? shortDate(job.last_date) : 'Open'}</Fact>
          <Fact icon="clock" label="Posted">{postedLabel(job.created_at)}</Fact>
        </dl>
      </header>

      {job.skills?.length > 0 && (
        <section className="card">
          <h2>Skills</h2>
          <ul className="skill-chips">{job.skills.map(s => <li key={s}>{s}</li>)}</ul>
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

      {/* Desktop: a sticky side panel. Phones: after the details. */}
      <aside className="job-side">
        <section className="card apply-card">
          <h2>Ready to apply?</h2>
          <p className={soon ? 'countdown soon' : 'countdown'}>
            <span aria-hidden="true">{soon ? '🔥' : '⏳'}</span> {deadlineLabel(job)}
          </p>
          <ApplyButton apply={apply} className="wide-only" />
          {job.apply_email && apply?.href.startsWith('mailto:') && <p className="muted small">{job.apply_email}</p>}
          <hr />
          <h3>Know someone who'd fit?</h3>
          <p className="muted small">Pass it on. One share could change someone's year.</p>
          <ShareButtons job={job} url={url} />
          {source && (
            <p className="small source">
              <a href={source} target="_blank" rel="noopener noreferrer nofollow">View the original post<Icon name="external" size={14} /></a>
            </p>
          )}
        </section>
        <SafetyNote />
      </aside>

      <HelpfulVote jobId={job.id} />

      {similar.length > 0 && (
        <section className="similar">
          <h2>Similar openings</h2>
          <ul className="job-list">{similar.map((j, i) => <JobCard key={j.id} job={j} index={i} />)}</ul>
        </section>
      )}
      </div>

      {/* Phones: Apply and WhatsApp always within thumb reach. */}
      {apply && (
        <div className="action-bar">
          <ApplyButton apply={apply} />
          <a className="button whatsapp icon-only" href={whatsappUrl(shareText(job, url))} target="_blank" rel="noopener noreferrer" aria-label="Share on WhatsApp">
            <Icon name="chat" size={22} />
          </a>
        </div>
      )}
      {refer && <ReferPrompt onClose={() => setRefer(false)} />}
    </article>
  );
}
