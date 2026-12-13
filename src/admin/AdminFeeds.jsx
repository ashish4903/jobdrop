import { useEffect, useRef, useState } from 'react';
import { navigate } from '../lib/router.js';
import { clearJobsCache } from '../lib/useJobs.js';
import { isOpen } from '../lib/jobs.js';
import {
  BOARDS, BOARD_NAMES, boardUrl, checkSource, detectBoard, loadFeed, parseBoardLink, stashRole, suggestions, takenDown,
} from '../lib/feeds.js';
import {
  addSource, closeJob, listFeedJobs, listSkips, listSources, removeSource, setSourceActive, skipRole,
} from './adminApi.js';

const PAGE = 20;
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
  const board = parseBoardLink(form.link);
  const findFirst = !board && looksLikePage(form.link);

  const set = key => e => {
    setForm(f => ({ ...f, [key]: e.target.value }));
    setErrors(errs => without(errs, key));
    setTest(null);
    setChoices(null);
  };

  const check = (values = form) => {
    const out = checkSource(values);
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
      setTest({
        state: 'error',
        text: system
          ? `This page uses ${system}, which JobDrop can't read yet. Add its jobs by hand instead.`
          : `No ${BOARD_NAMES} board found on that page. Add its jobs by hand instead.`,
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
        <button type="button" className="button small ghost" onClick={() => (findFirst ? findBoard() : runTest())} disabled={test?.state === 'loading'}>
          {findFirst ? 'Find job board' : 'Test'}
        </button>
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
  const [results, setResults] = useState({}); // source id -> { state, data, error }
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [shown, setShown] = useState(PAGE);
  const alive = useRef(true);

  const load = source => {
    setResults(r => ({ ...r, [source.id]: { state: 'loading' } }));
    loadFeed(source)
      .then(data => alive.current && setResults(r => ({ ...r, [source.id]: { state: 'ok', data } })))
      .catch(e => alive.current && setResults(r => ({ ...r, [source.id]: { state: 'error', error: e.message } })));
  };

  useEffect(() => {
    alive.current = true;
    Promise.all([listSources(), listSkips(), listFeedJobs()])
      .then(([s, k, j]) => {
        if (!alive.current) return;
        setSources(s);
        setSkips(k);
        setFeedJobs(j);
        s.filter(x => x.active).forEach(load);
      })
      .catch(e => alive.current && setError(e.message));
    return () => { alive.current = false; };
  }, []);

  const loaded = (sources || []).filter(s => s.active && results[s.id]?.data).map(s => ({ source: s, data: results[s.id].data }));
  const roles = suggestions(loaded, { postedKeys: feedJobs.map(j => j.feed_key), skipped: skips });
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

  const publish = role => {
    stashRole(role);
    navigate(`/admin?new&feed=${encodeURIComponent(role.key)}`);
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
    if (next.active) load(next);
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
    load(source);
  };

  const status = source => {
    if (!source.active) return 'Paused';
    const r = results[source.id];
    if (!r || r.state === 'loading') return 'Checking…';
    if (r.state === 'error') return `Couldn't load: ${r.error}`;
    const fresh = roles.filter(x => x.source.id === source.id).length;
    return `${r.data.roles.length} in your places · ${fresh} new${r.data.complete ? '' : ' · partial list'}`;
  };

  return (
    <section className="admin admin-feeds">
      <div className="admin-head">
        <h2>Company feeds {roles.length > 0 && <span className="badge">{roles.length} new</span>}</h2>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {!sources && !error && <p className="muted">Loading…</p>}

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
          {roles.length === 0 && <p className="muted empty-tab">No new roles right now. Feeds are checked each time you open Admin.</p>}
          <ul className="admin-list">
            {roles.slice(0, shown).map(role => (
              <li key={role.key} className="card admin-row feed-row">
                <div>
                  <p className="admin-title">{role.title}</p>
                  <p className="muted small">
                    {role.company}{role.location && ` · ${role.location}`}{role.remote && !/remote/i.test(role.location) ? ' · Remote' : ''}
                    {role.posted && ` · ${dateLabel(role.posted)}`}
                  </p>
                </div>
                <div className="row-actions">
                  <button type="button" className="button small" onClick={() => publish(role)}>Review &amp; publish</button>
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
              Follow companies that post on {BOARD_NAMES}, and their new roles in your places
              show up here to review and publish.
            </p>
          )}
          <ul className="admin-list">
            {sources.map(source => (
              <li key={source.id} className={source.active ? 'card admin-row source-row' : 'card admin-row source-row paused'}>
                <div>
                  <p className="admin-title">{source.company}</p>
                  <p className="muted small">
                    {BOARDS[source.ats]} · {source.slug}{source.places.length > 0 && ` · ${source.places.join(', ')}`}
                  </p>
                  <p className={results[source.id]?.state === 'error' && source.active ? 'small form-error' : 'small'}>{status(source)}</p>
                </div>
                <div className="row-actions">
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
