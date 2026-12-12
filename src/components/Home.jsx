import { useMemo } from 'react';
import ChannelBanner from './ChannelBanner.jsx';
import CategoryChips from './CategoryChips.jsx';
import EmptyArt from './EmptyArt.jsx';
import Filters from './Filters.jsx';
import JobCard from './JobCard.jsx';
import QuickFilters from './QuickFilters.jsx';
import SearchBox from './SearchBox.jsx';
import StoriesStrip from './StoriesStrip.jsx';
import ShareJobCta from './ShareJobCta.jsx';
import { useJobs } from '../lib/useJobs.js';
import { navigate } from '../lib/router.js';
import { hasBackend } from '../lib/config.js';
import { postedToday } from '../lib/brand.js';
import { filterJobs, filtersFromQuery, filtersToSearch, isOpen, locations, sortJobs } from '../lib/jobs.js';

function Skeleton() {
  return (
    <ul className="job-list" aria-hidden="true">
      {[0, 1, 2, 3].map(i => (
        <li key={i} className="job-card skeleton">
          <span className="sk sk-avatar" /><span className="sk sk-line" /><span className="sk sk-line short" />
        </li>
      ))}
    </ul>
  );
}

function Message({ title, text, action }) {
  return (
    <section className="empty card">
      <EmptyArt />
      <h2>{title}</h2>
      {text && <p className="muted">{text}</p>}
      {action}
    </section>
  );
}

export default function Home({ query }) {
  const { jobs, error, loading, retry } = useJobs();
  const search = query.toString();
  const filters = useMemo(() => filtersFromQuery(new URLSearchParams(search)), [search]);
  const open = useMemo(() => (jobs || []).filter(j => isOpen(j)), [jobs]);
  const shown = useMemo(() => sortJobs(filterJobs(open, filters), filters.sort), [open, filters]);
  const places = useMemo(() => locations(open), [open]);
  const fresh = useMemo(() => open.filter(j => postedToday(j)).length, [open]);
  const setFilters = f => navigate(`/${filtersToSearch(f)}`, { replace: true });
  const set = key => value => setFilters({ ...filters, [key]: value || undefined });

  let body;
  if (!hasBackend) {
    body = <Message title="Openings are on their way" text="The first jobs will appear here soon. Check back shortly." />;
  } else if (loading && !jobs) {
    body = <Skeleton />;
  } else if (error && !jobs) {
    body = (
      <Message title="Couldn't load jobs" text="Check your connection and try again."
        action={<button type="button" className="button" onClick={retry}>Try again</button>} />
    );
  } else if (!open.length) {
    body = <Message title="Openings are on their way" text="New jobs are added often. Check back soon, or share JobDrop with a friend who's looking." />;
  } else if (!shown.length) {
    body = (
      <Message title="No jobs match" text="Try fewer filters or a different word."
        action={<button type="button" className="button" onClick={() => setFilters({ sort: filters.sort })}>Clear filters</button>} />
    );
  } else {
    body = (
      <ul className="job-list">
        {shown.map((job, i) => <JobCard key={job.id} job={job} index={i} />)}
      </ul>
    );
  }

  return (
    <>
      <section className="hero wrap">
        <p className="eyebrow"><span aria-hidden="true">☀️</span> Fresh openings, hand-picked</p>
        <h1>Your next job is <span className="glow">one drop</span> away.</h1>
        <p className="lead">Search, apply, and pass openings on to friends with one tap. Free, always.</p>
        {open.length > 0 && <SearchBox value={filters.q} onChange={set('q')} />}
        {open.length > 0 && (
          <ul className="stats" aria-label="Today on JobDrop">
            <li><strong>{open.length}</strong> open {open.length === 1 ? 'job' : 'jobs'}</li>
            {fresh > 0 && <li><strong>{fresh}</strong> new today</li>}
            <li>No sign-up</li>
          </ul>
        )}
      </section>

      <div className="wrap content">
        <ChannelBanner />
        {open.length > 0 && <CategoryChips jobs={open} value={filters.cat} onChange={set('cat')} />}
        {open.length > 0 && <QuickFilters filters={filters} onChange={setFilters} />}
        {open.length > 0 && <Filters filters={filters} locations={places} onChange={setFilters} />}
        {open.length > 0 && shown.length > 0 && (
          <div className="list-head">
            <h2>{shown.length === open.length ? 'Latest openings' : 'Matching openings'}</h2>
            <p className="count" aria-live="polite">{shown.length === open.length ? `${open.length} open` : `${shown.length} of ${open.length}`}</p>
          </div>
        )}
        {body}
        {hasBackend && <ShareJobCta />}
        {hasBackend && <StoriesStrip />}
      </div>
    </>
  );
}
