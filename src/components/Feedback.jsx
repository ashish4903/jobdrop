import { useState } from 'react';
import Link from './Link.jsx';
import { EMPTY_FEEDBACK, KINDS, MESSAGE_MAX, RATINGS, checkFeedback, cleanPage } from '../lib/feedback.js';
import { submitFeedback } from '../lib/api.js';

// Where the visitor came from on this site, e.g. "/job/<id>" from "Tell us more".
function fromPage(query) {
  const from = cleanPage(query?.get('from'));
  if (from) return from;
  try {
    const ref = new URL(document.referrer);
    return ref.origin === window.location.origin ? cleanPage(ref.pathname) : null;
  } catch {
    return null;
  }
}

export default function Feedback({ query }) {
  const [page] = useState(() => fromPage(query));
  const [form, setForm] = useState(EMPTY_FEEDBACK);
  const [trap, setTrap] = useState('');
  const [errors, setErrors] = useState({});
  const [state, setState] = useState('idle'); // idle | sending | sent | failed

  const update = (key, value) => {
    setForm(f => ({ ...f, [key]: value }));
    setErrors(prev => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const send = async e => {
    e.preventDefault();
    const { row, errors: found } = checkFeedback(form, page);
    setErrors(found);
    if (Object.keys(found).length) {
      document.querySelector('.feedback-form .has-error input, .feedback-form .has-error textarea')?.focus();
      return;
    }
    // Bots fill every field, including the hidden one: thank them and send nothing.
    if (trap) { setState('sent'); return; }
    setState('sending');
    try {
      await submitFeedback(row);
      setState('sent');
    } catch {
      setState('failed');
    }
  };

  return (
    <div className="wrap feedback-page">
      <header className="page-hero">
        <p className="eyebrow"><span aria-hidden="true">💬</span> Feedback</p>
        <h1>Help us make JobDrop <span className="glow">better.</span></h1>
        <p className="lead">Ideas, problems, kind words: every message is read.</p>
      </header>

      <div className="content">
        {state === 'sent' ? (
          <section className="card feedback-form sent" role="status">
            <p className="refer-emoji" aria-hidden="true">💛</p>
            <h2>Thank you!</h2>
            <p className="muted">
              {form.contact.trim() ? "We've got your message and will get back to you if needed." : "We've got your message."}
            </p>
            <Link className="button" to="/">Back to jobs</Link>
          </section>
        ) : (
          <form className="card form feedback-form" onSubmit={send} noValidate>
            <fieldset className="rating">
              <legend>How do you like JobDrop? <span className="muted small">(optional)</span></legend>
              <div className="rating-row">
                {RATINGS.map(([n, emoji, label]) => (
                  <label key={n} className={form.rating === n ? 'rating-option on' : 'rating-option'}>
                    <input type="radio" name="rating" value={n} checked={form.rating === n} onChange={() => update('rating', n)} />
                    <span className="rating-emoji" aria-hidden="true">{emoji}</span>
                    <span className="rating-label">{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset className="kinds">
              <legend>What's it about?</legend>
              <div className="kind-row">
                {Object.entries(KINDS).map(([key, [emoji, label]]) => (
                  <label key={key} className={form.kind === key ? 'kind-chip on' : 'kind-chip'}>
                    <input type="radio" name="kind" value={key} checked={form.kind === key} onChange={() => update('kind', key)} />
                    <span className="chip-emoji" aria-hidden="true">{emoji}</span>{label}
                  </label>
                ))}
              </div>
            </fieldset>

            <label className={errors.message ? 'field has-error' : 'field'}>
              <span>Your message<em aria-hidden="true"> *</em></span>
              <textarea rows={6} value={form.message} onChange={e => update('message', e.target.value)} maxLength={MESSAGE_MAX + 50}
                placeholder="What would make JobDrop more useful for you?" />
              {errors.message
                ? <small className="field-error">{errors.message}</small>
                : <small className="muted">{form.message.trim().length}/{MESSAGE_MAX}</small>}
            </label>

            <label className={errors.contact ? 'field has-error' : 'field'}>
              <span>Email or phone <span className="muted small">(optional, only if you'd like a reply)</span></span>
              <input value={form.contact} onChange={e => update('contact', e.target.value)} maxLength={254} autoComplete="email" inputMode="email" />
              {errors.contact
                ? <small className="field-error">{errors.contact}</small>
                : <small className="muted">Only the JobDrop team sees this, and it's used only to reply to you. It's deleted along with your message.</small>}
            </label>

            <div className="hp" aria-hidden="true">
              <label>Website<input tabIndex={-1} autoComplete="off" value={trap} onChange={e => setTrap(e.target.value)} /></label>
            </div>
            {state === 'failed' && <p className="form-error" role="alert">Couldn't send it right now. Please try again in a little while.</p>}
            <button type="submit" className="button" disabled={state === 'sending'}>
              {state === 'sending' ? 'Sending…' : 'Send feedback'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
