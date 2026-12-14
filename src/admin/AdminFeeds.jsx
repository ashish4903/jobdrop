import { useEffect, useRef, useState } from 'react';
import { navigate } from '../lib/router.js';
import { clearJobsCache } from '../lib/useJobs.js';
import { isOpen } from '../lib/jobs.js';
import {
  BOARDS, BOARD_NAMES, boardUrl, checkSource, detectBoard, loadFeed, parseBoardLink, stashRole, storedFeed, suggestions,
  takenDown, timeAgo,
} from '../lib/feeds.js';
import {
  addSource, closeJob, feedRoleDescription, listFeedJobs, listFeedRoles, listSkips, listSources, removeSource,
  setAutoPublish, setSourceActive, skipRole,
} from './adminApi.js';

const PAGE = 20;
const SOURCE_NAMES = { ...BOARDS, site: 'Careers page' };
const BADGES = {
  page: ['page-badge', 'Read from the page · check details', 'This page has no job data, so the title and text were taken from the page as it is. Check every detail.'],
  ai: ['ai-badge', 'AI-read · check details', 'Read from the page by AI. Check every detail.'],
};
const RUNS_PAGE = 'https://github.com/ashish4903/jobdrop/actions/workflows/harvest.yml';
const STALE_MS = 26 * 3600 * 1000; // the runs are 12 hours apart
const EMPTY_NEW = { link: '', company: '', places: 'india, remote' };
const without = (obj, key) => {
  const next = { ...obj };
  delete next[key];
  return next;
};
// Something that could be a web page's address (not yet a job-board link).
const looksLikePage = link => /^(https?:\/\/)?[^\s/]+\.[a-z]{2,}(\/\S*)?$/i.test(link.trim());
const dateLabel = d => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');

function AddSource({ onAdded }) {
  const [form, setForm] = useState(EMPTY_NEW);
  const [errors, setErrors] = useState({});
  const [test, setTest] = useState(null); // { state: 'loading' | 'ok' | 'error', text }
  const [saving, setSaving] = useState(false);
  const [choices, setChoices] = useState(null); // several boards found on one careers page
  const [asPage, setAsPage] = useState(false); // follow the careers page itself (no board found)
  const [canFollowPage, setCanFollowPage] = useState(false);
  const board = parseBoardLink(form.link);
  const findFirst = !board && looksLikePage(form.link) && !asPage;

  const set = key => e => {
    setForm(f => ({ ...f, [key]: e.target.value }));
    setErrors(errs => without(errs, key));
    if (key === 'link') {
      setTest(null);
      setChoices(null);
      setAsPage(false);
      setCanFollowPage(false);
    }
  };

  const check = (values = form) => {
    const out = checkSource({ ...values, site: asPage });
    setErrors(out.errors);
    return out;
  };

  const runTest = async (values = form) => {
    const { row, errors: found } = check(values);
    if (found.link || found.places) return;
    setTest({ state: 'loading', text: 'Checking the job board…' });
    try {
      const data = await loadFeed(row);
      if (!values.company.trim() && data.company) setForm(f => ({ ...f, company: data.company }));
      if (data.company) setErrors(errs => without(errs, 'company'));
      setTest({ state: 'ok', text: `${data.total} ${data.total === 1 ? 'role' : 'roles'} on the board, ${data.roles.length} in your places.` });
    } catch (e) {
      setTest({ state: 'error', text: e.message });
    }
  };

  // Use one of the boards found on a careers page, and check it straight away.
  const pick = found => {
    const next = { ...form, link: boardUrl(found) };
    setForm(next);
    setChoices(null);
    runTest(next);
  };

  const findBoard = async () => {
    setErrors(errs => without(errs, 'link'));
    setChoices(null);
    setTest({ state: 'loading', text: 'Looking for the job board on that page…' });
    try {
      const { boards, system } = await detectBoard(form.link);
      if (boards.length === 1) return pick(boards[0]);
      if (boards.length > 1) {
        setChoices(boards);
        return setTest({ state: 'ok', text: `Found ${boards.length} job boards on that page. Pick one:` });
      }
      setCanFollowPage(true);
      setTest({
        state: 'error',
        text: `${system ? `This page uses ${system}, which has no public job feed.` : `No ${BOARD_NAMES} board found on that page.`}`
          + ' You can follow the page itself: the automatic checks then read its job pages.',
      });
    } catch (e) {
      setTest({ state: 'error', text: e.message });
    }
  };

  const save = async e => {
    e.preventDefault();
    const { row, errors: found } = check();
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      onAdded(await addSource(row));
      setForm(EMPTY_NEW);
      setTest(null);
      setAsPage(false);
      setCanFollowPage(false);
    } catch (err) {
      setErrors({ link: err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="card form feed-add" onSubmit={save} noValidate>
      <p className="admin-title">Follow a company</p>
      <label className={errors.link ? 'field has-error' : 'field'}>
        <span>Careers-page link</span>
        <input value={form.link} onChange={set('link')} inputMode="url" autoComplete="off" placeholder="https://acme.com/careers" />
        {errors.link
          ? <small className="field-error">{errors.link}</small>
          : <small className="muted">{board ? `${BOARDS[board.ats]} · ${board.slug}` : `A company's careers page, or a link from ${BOARD_NAMES}.`}</small>}
      </label>
      {canFollowPage && !asPage && (
        <div className="row-actions">
          <button type="button" className="button small ghost" onClick={() => {
            setAsPage(true);
            setTest({ state: 'ok', text: 'This careers page will be followed. Add the company name and tap Add company.' });
          }}>Follow this page anyway</button>
        </div>
      )}
      {asPage && (
        <p className="muted small">
          Read by the automatic checks (about 7 AM and 7 PM): job data on each job page where the site has it,
          otherwise the page's heading and text, for you to check. Sites that block automated visits or need a login can't be read.
        </p>
      )}
      <label className={errors.company ? 'field has-error' : 'field'}>
        <span>Company name</span>
        <input value={form.company} onChange={set('company')} maxLength={80} />
        {errors.company && <small className="field-error">{errors.company}</small>}
      </label>
      <label className={errors.places ? 'field has-error' : 'field'}>
        <span>Places</span>
        <input value={form.places} onChange={set('places')} placeholder="india, pune, remote" />
        {errors.places
          ? <small className="field-error">{errors.places}</small>
          : <small className="muted">Only roles whose location mentions one of these are suggested. "remote" also matches remote roles. Leave empty for all.</small>}
      </label>
      {test && <p className={test.state === 'error' ? 'form-error small' : 'note'} role="status">{test.text}</p>}
      {choices && (
        <div className="row-actions feed-choices">
          {choices.map(c => (
            <button key={`${c.ats}:${c.slug}`} type="button" className="button small ghost" onClick={() => pick(c)}>
              {BOARDS[c.ats]} · {c.slug}
            </button>
          ))}
        </div>
      )}
      <div className="row-actions">
        {!asPage && (
          <button type="button" className="button small ghost" onClick={() => (findFirst ? findBoard() : runTest())} disabled={test?.state === 'loading'}>
            {findFirst ? 'Find job board' : 'Test'}
          </button>
        )}
        <button type="submit" className="button small" disabled={saving}>{saving ? 'Adding…' : 'Add company'}</button>
      </div>
    </form>
  );
}

// Company career feeds: roles from the job boards of companies you follow, to review and publish,
// and posted jobs the company has since taken down, to close.
export default function AdminFeeds() {
  const [sources, setSources] = useState(null);
  const [skips, setSkips] = useState([]);
  const [feedJobs, setFeedJobs] = useState([]);
  const [results, setResults] = useState({}); // source id -> { state, data, error }, for companies not run yet
  const [stored, setStored] = useState([]); // feed_roles saved by the automatic runs
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [openedAt] = useState(() => Date.now());
  const alive = useRef(true);

  // A company the automatic runs haven't checked yet (just added) is read live, as before.
  const load = source => {
    setResults(r => ({ ...r, [source.id]: { state: 'loading' } }));
    loadFeed(source)
      .then(data => alive.current && setResults(r => ({ ...r, [source.id]: { state: 'ok', data } })))
      .catch(e => alive.current && setResults(r => ({ ...r, [source.id]: { state: 'error', error: e.message } })));
  };
  // Careers pages (site) are only read by the automatic runs.
  const live = s => s.active && !s.last_run_at && s.ats !== 'site';

  useEffect(() => {
    alive.current = true;
    Promise.all([listSources(), listSkips(), listFeedJobs(), listFeedRoles()])
      .then(([s, k, j, f]) => {
        if (!alive.current) return;
        setSources(s);
        setSkips(k);
        setFeedJobs(j);
        setStored(f);
        s.filter(live).forEach(load);
      })
      .catch(e => alive.current && setError(e.message));
    return () => { alive.current = false; };
  }, []);

  const postedKeys = feedJobs.map(j => j.feed_key);
  const feedOf = s => (s.last_run_at ? storedFeed(s, stored, postedKeys) : results[s.id]?.data);
  const loaded = (sources || []).filter(s => s.active && feedOf(s)).map(s => ({ source: s, data: feedOf(s) }));
  const lastRun = (sources || []).map(s => s.last_run_at).filter(Boolean).sort().pop();
  const roles = suggestions(loaded, { postedKeys, skipped: skips });
  const gone = takenDown(feedJobs.filter(j => j.status === 'published' && isOpen(j)), loaded);

  const act = async (id, fn) => {
    setBusy(id);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  };

  const publish = role => act(role.key, async () => {
    // Saved roles come without their description, to keep the list small; fetch it now.
    const description = role.description || (role.source.last_run_at ? await feedRoleDescription(role.key) : '');
    stashRole({ ...role, description });
    navigate(`/admin?new&feed=${encodeURIComponent(role.key)}`);
  });
  const autoPublish = source => {
    const on = !source.auto_publish;
    if (on && !window.confirm(`Publish new roles from ${source.company} automatically, without your review?\n\n`
      + 'Only roles first seen from now on are published (not the ones waiting below), at the next automatic check.'
      + (source.ats === 'site' ? '\n\nRoles read from a page without job data always wait for your review.' : ''))) return;
    act(source.id, async () => {
      const next = await setAutoPublish(source.id, on);
      setSources(list => list.map(s => (s.id === next.id ? next : s)));
    });
  };
  const skip = role => act(role.key, async () => {
    await skipRole(role.key);
    setSkips(s => [...s, role.key]);
  });
  const close = jobs => act(jobs.length === 1 ? jobs[0].id : 'all', async () => {
    for (const job of jobs) {
      await closeJob(job.id);
      setFeedJobs(list => list.map(j => (j.id === job.id ? { ...j, status: 'closed' } : j)));
    }
    clearJobsCache();
  });
  const toggle = source => act(source.id, async () => {
    const next = await setSourceActive(source.id, !source.active);
    setSources(list => list.map(s => (s.id === next.id ? next : s)));
    if (live(next)) load(next);
  });
  const remove = source => {
    if (!window.confirm(`Stop following ${source.company}? Jobs you already posted stay.`)) return;
    act(source.id, async () => {
      await removeSource(source.id);
      setSources(list => list.filter(s => s.id !== source.id));
    });
  };
  const added = source => {
    setSources(list => [...list, source].sort((a, b) => a.company.localeCompare(b.company)));
    if (live(source)) load(source);
  };

  // -> { text, bad }
  const status = source => {
    if (!source.active) return { text: 'Paused' };
    const fresh = roles.filter(x => x.source.id === source.id).length;
    if (source.last_run_at) {
      const when = `Checked ${timeAgo(source.last_run_at)}`;
      if (source.last_ok === false) return { text: `${when}: ${source.last_error || 'the check failed.'}`, bad: true };
      return { text: `${when} · ${source.last_count ?? 0} in your places · ${fresh} new${source.last_complete ? '' : ' · partial list'}` };
    }
    if (source.ats === 'site') return { text: 'Waiting for the first automatic check (about 7 AM or 7 PM), or run it now on GitHub.' };
    const r = results[source.id];
    if (!r || r.state === 'loading') return { text: 'Checking…' };
    if (r.state === 'error') return { text: `Couldn't load: ${r.error}`, bad: true };
    return { text: `${r.data.roles.length} in your places · ${fresh} new${r.data.complete ? '' : ' · partial list'}` };
  };
  const stale = lastRun && openedAt - new Date(lastRun) > STALE_MS;

  return (
    <section className="admin admin-feeds">
      <div className="admin-head">
        <h2>Company feeds {roles.length > 0 && <span className="badge">{roles.length} new</span>}</h2>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {!sources && !error && <p className="muted">Loading…</p>}
      {sources?.length > 0 && (
        stale ? (
          <p className="form-error small feed-health" role="status">
            The automatic check hasn't run since {timeAgo(lastRun)}.{' '}
            <a href={RUNS_PAGE} target="_blank" rel="noopener noreferrer">Open it on GitHub</a> and press Run workflow
            (GitHub pauses schedules after 60 days without changes to the repository).
          </p>
        ) : (
          <p className="muted small feed-health">
            {lastRun
              ? `Checked automatically twice a day · last run ${timeAgo(lastRun)}.`
              : 'Automatic checks are not set up yet, so companies are checked each time you open Admin.'}
          </p>
        )
      )}

      {gone.length > 0 && (
        <div className="card feed-gone">
          <p className="admin-title">No longer listed by the company</p>
          <p className="muted small">These jobs came from a company feed, and the company has taken the role down. It's probably filled.</p>
          <ul className="admin-list">
            {gone.map(job => (
              <li key={job.id} className="feed-gone-row">
                <span><strong>{job.title}</strong> <span className="muted small">at {job.company}</span></span>
                <button type="button" className="button small ghost" disabled={Boolean(busy)} onClick={() => close([job])}>Close</button>
              </li>
            ))}
          </ul>
          {gone.length > 1 && (
            <button type="button" className="button small" disabled={Boolean(busy)} onClick={() => close(gone)}>
              {busy === 'all' ? 'Closing…' : `Close all ${gone.length}`}
            </button>
          )}
        </div>
      )}

      {sources?.length > 0 && (
        <>
          <p className="admin-title feed-sub">Suggested</p>
          {roles.length === 0 && <p className="muted empty-tab">No new roles right now.</p>}
          <ul className="admin-list">
            {roles.slice(0, shown).map(role => (
              <li key={role.key} className="card admin-row feed-row">
                <div>
                  <p className="admin-title">
                    {role.title}
                    {BADGES[role.method] && (
                      <span className={`badge ${BADGES[role.method][0]}`} title={BADGES[role.method][2]}>{BADGES[role.method][1]}</span>
                    )}
                  </p>
                  <p className="muted small">
                    {role.company}{role.location && ` · ${role.location}`}{role.remote && !/remote/i.test(role.location) ? ' · Remote' : ''}
                    {role.posted && ` · ${dateLabel(role.posted)}`}
                  </p>
                </div>
                <div className="row-actions">
                  <button type="button" className="button small" disabled={busy === role.key} onClick={() => publish(role)}>Review &amp; publish</button>
                  <a className="button small ghost" href={role.url} target="_blank" rel="noopener noreferrer nofollow">Open ↗</a>
                  <button type="button" className="button small ghost" disabled={busy === role.key} onClick={() => skip(role)}>Skip</button>
                </div>
              </li>
            ))}
          </ul>
          {roles.length > shown && (
            <button type="button" className="button small ghost" onClick={() => setShown(n => n + PAGE)}>
              Show more ({roles.length - shown})
            </button>
          )}
        </>
      )}

      {sources && (
        <>
          <p className="admin-title feed-sub">Companies you follow</p>
          {sources.length === 0 && (
            <p className="muted small">
              Follow companies that post on {BOARD_NAMES}, or any company's careers page, and their new
              roles in your places show up here to review and publish.
            </p>
          )}
          <ul className="admin-list">
            {sources.map(source => (
              <li key={source.id} className={source.active ? 'card admin-row source-row' : 'card admin-row source-row paused'}>
                <div>
                  <p className="admin-title">{source.company}</p>
                  <p className="muted small">
                    {source.ats === 'site' && source.url
                      ? <a href={source.url} target="_blank" rel="noopener noreferrer nofollow">{SOURCE_NAMES.site} · {source.slug} ↗</a>
                      : `${SOURCE_NAMES[source.ats] || source.ats} · ${source.slug}`}
                    {source.places.length > 0 && ` · ${source.places.join(', ')}`}
                    {source.auto_publish && <> · <strong className="auto-on">Publishes automatically</strong></>}
                  </p>
                  <p className={status(source).bad ? 'small form-error' : 'small'}>{status(source).text}</p>
                </div>
                <div className="row-actions">
                  <button type="button" className="button small ghost" disabled={busy === source.id} onClick={() => autoPublish(source)}
                    aria-pressed={Boolean(source.auto_publish)}>
                    {source.auto_publish ? 'Stop auto-publish' : 'Auto-publish'}
                  </button>
                  <button type="button" className="button small ghost" disabled={busy === source.id} onClick={() => toggle(source)}>
                    {source.active ? 'Pause' : 'Resume'}
                  </button>
                  <button type="button" className="button small ghost" disabled={busy === source.id} onClick={() => remove(source)}>Remove</button>
                </div>
              </li>
            ))}
          </ul>
          <AddSource onAdded={added} />
        </>
      )}
    </section>
  );
}
