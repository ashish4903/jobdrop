import { useEffect, useState } from 'react';
import Link from './Link.jsx';
import { EMPTY_SHARE, NOTE_MAX, checkShare } from '../lib/submissions.js';
import { findOpenJobByLink, submitJob } from '../lib/api.js';
import { navigate } from '../lib/router.js';
import { isAdminDevice } from '../lib/saved.js';
import { hasShareParams, readShared, stashShared } from '../lib/shareTarget.js';

function Field({ label, error, hint, children, required }) {
  return (
    <label className={error ? 'field has-error' : 'field'}>
      <span>{label}{required && <em aria-hidden="true"> *</em>}</span>
      {children}
      {hint && !error && <small className="muted">{hint}</small>}
      {error && <small className="field-error">{error}</small>}
    </label>
  );
}

const RULES = [
  ['🔗', 'A real opening', 'A LinkedIn post, a company careers page or an official application form.'],
  ['🛡️', 'Never pay to apply', "Skip anything that asks for a fee, a deposit or bank details. We check every job before it goes live."],
  ['🙌', 'Credit, if you like', "Add your first name and we'll show \"Shared by\" on the job."],
];

export default function ShareJob({ query = new URLSearchParams() }) {
  const fromApp = hasShareParams(query);
  // Shared from another app (the installed JobDrop app's share target): start from what was shared.
  const [form, setForm] = useState(() => {
    const got = fromApp && readShared(query);
    return got ? { ...EMPTY_SHARE, url: got.url, note: got.note } : EMPTY_SHARE;
  });
  const [trap, setTrap] = useState('');
  const [errors, setErrors] = useState({});
  const [existing, setExisting] = useState(null);
  const [state, setState] = useState('idle'); // idle | sending | sent | failed

  const set = key => e => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm(f => ({ ...f, [key]: value }));
    if (key === 'url') setExisting(null);
    setErrors(prev => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  useEffect(() => {
    if (!fromApp) return;
    const got = readShared(query);
    // On the admin's own phone a share goes straight to the "Add a job" form, filled in.
    if (got && isAdminDevice()) {
      stashShared(got);
      navigate('/admin?new&shared=1', { replace: true });
    } else {
      // Keep the shared text out of the address bar (and out of a reload).
      navigate('/share', { replace: true });
    }
  }, [fromApp, query]);

  const send = async e => {
    e.preventDefault();
    const { row, errors: found } = checkShare(form);
    setErrors(found);
    if (Object.keys(found).length) {
      document.querySelector('.share-form .has-error input, .share-form .has-error textarea')?.focus();
      return;
    }
    // Bots fill every field, including the hidden one: thank them and send nothing.
    if (trap) { setState('sent'); return; }
    setState('sending');
    try {
      const already = await findOpenJobByLink(row.url).catch(() => null);
      if (already) {
        setExisting(already);
        setState('idle');
        return;
      }
      await submitJob(row);
      setState('sent');
    } catch {
      setState('failed');
    }
  };

  const again = () => {
    setForm(f => ({ ...EMPTY_SHARE, first_name: f.first_name, credit: f.credit }));
    setState('idle');
  };

  if (fromApp && isAdminDevice()) return <p className="wrap muted">Opening the job form…</p>;

  return (
    <div className="wrap share-page">
      <header className="page-hero">
        <p className="eyebrow"><span aria-hidden="true">🤲</span> Share a job</p>
        <h1>Know an opening? <span className="glow">Pass it on.</span></h1>
        <p className="lead">Send us a job you've seen. We check it and post it, so it reaches everyone looking.</p>
      </header>

      <div className="content share-layout">
        <ul className="share-rules">
          {RULES.map(([emoji, title, text]) => (
            <li key={title} className="card">
              <span className="chip-emoji" aria-hidden="true">{emoji}</span>
              <div><strong>{title}</strong><p className="muted small">{text}</p></div>
            </li>
          ))}
        </ul>

        {state === 'sent' ? (
          <section className="card share-form sent" role="status">
            <p className="refer-emoji" aria-hidden="true">🙏</p>
            <h2>Thank you!</h2>
            <p className="muted">We'll check it and post it if it's a real, open job. You're helping someone find work.</p>
            <div className="row-actions center">
              <button type="button" className="button" onClick={again}>Share another</button>
              <Link className="button ghost" to="/">Browse jobs</Link>
            </div>
          </section>
        ) : (
          <form className="card form share-form" onSubmit={send} noValidate>
            <Field label="Link to the job" error={errors.url} required
              hint="On LinkedIn: tap Share, then Copy link. Or the company's careers page.">
              <input type="url" inputMode="url" value={form.url} onChange={set('url')} placeholder="https://www.linkedin.com/posts/…" autoComplete="off" />
            </Field>
            {existing && (
              <p className="note" role="status">
                Good news: this one is already on JobDrop: <Link to={`/job/${existing.id}`}>{existing.title} at {existing.company}</Link>.
              </p>
            )}
            <Field label="Details (optional)" error={errors.note}
              hint={`Paste the post's text, or add the role, company, place and last date. ${form.note.trim().length}/${NOTE_MAX}`}>
              <textarea rows={6} value={form.note} onChange={set('note')} maxLength={NOTE_MAX + 100}
                placeholder="We're hiring a Data Analyst in Pune. Freshers welcome. Apply by 31 Dec…" />
            </Field>
            <Field label="Your first name (optional)" error={errors.first_name}>
              <input value={form.first_name} onChange={set('first_name')} maxLength={40} autoComplete="given-name" />
            </Field>
            <label className={form.first_name.trim() ? 'check' : 'check disabled'}>
              <input type="checkbox" checked={form.credit && Boolean(form.first_name.trim())} disabled={!form.first_name.trim()} onChange={set('credit')} />
              <span>Show "Shared by {form.first_name.trim() || 'your name'}" on the job</span>
            </label>
            <div className="hp" aria-hidden="true">
              <label>Website<input tabIndex={-1} autoComplete="off" value={trap} onChange={e => setTrap(e.target.value)} /></label>
            </div>
            {state === 'failed' && <p className="form-error" role="alert">Couldn't send it right now. Please try again in a little while.</p>}
            <button type="submit" className="button" disabled={state === 'sending'}>
              {state === 'sending' ? 'Sending…' : 'Share this job'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
