import { useMemo } from 'react';
import ChannelBanner from './ChannelBanner.jsx';
import Filters from './Filters.jsx';
import JobCard from './JobCard.jsx';
import { useJobs } from '../lib/useJobs.js';
import { navigate } from '../lib/router.js';
import { hasBackend } from '../lib/config.js';
import { filterJobs, filtersFromQuery, filtersToSearch, isOpen, locations } from '../lib/jobs.js';

function Skeleton() {
  return (
    <ul className="job-list" aria-hidden="true">
      {[0, 1, 2].map(i => <li key={i} className="job-card card skeleton" />)}
    </ul>
  );
}

function Message({ title, text, action }) {
  return (
    <section className="empty card">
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
  const shown = useMemo(() => filterJobs(open, filters), [open, filters]);
  const places = useMemo(() => locations(open), [open]);
  const setFilters = f => navigate(`/${filtersToSearch(f)}`, { replace: true });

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
    body = <Message title="Openings are on their way" text="New jobs are added often. Check back soon." />;
  } else if (!shown.length) {
    body = (
      <Message title="No jobs match" text="Try fewer filters or a different word."
        action={<button type="button" className="button" onClick={() => setFilters({})}>Clear filters</button>} />
    );
  } else {
    body = (
      <ul className="job-list">
        {shown.map(job => <JobCard key={job.id} job={job} />)}
      </ul>
    );
  }

  return (
    <>
      <section className="hero">
        <h1>Fresh job openings, all in one place.</h1>
        <p className="lead">Search, filter and apply. Share any opening with one tap.</p>
      </section>
      <ChannelBanner />
      {open.length > 0 && <Filters filters={filters} locations={places} onChange={setFilters} />}
      {open.length > 0 && shown.length > 0 && (
        <p className="count muted" aria-live="polite">
          {shown.length === open.length ? `${open.length} open ${open.length === 1 ? 'job' : 'jobs'}` : `${shown.length} of ${open.length} jobs`}
        </p>
      )}
      {body}
    </>
  );
}
