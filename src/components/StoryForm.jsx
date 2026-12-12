import { useState } from 'react';
import { EMPTY_STORY, STORY_MAX, checkStory } from '../lib/stories.js';
import { submitStory } from '../lib/api.js';

function Field({ label, error, hint, children }) {
  return (
    <label className={error ? 'field has-error' : 'field'}>
      <span>{label}</span>
      {children}
      {hint && !error && <small className="muted">{hint}</small>}
      {error && <small className="field-error">{error}</small>}
    </label>
  );
}

export default function StoryForm() {
  const [form, setForm] = useState(EMPTY_STORY);
  const [trap, setTrap] = useState('');
  const [errors, setErrors] = useState({});
  const [state, setState] = useState('idle'); // idle | sending | sent | failed

  const set = key => e => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm(f => ({ ...f, [key]: value }));
    setErrors(prev => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const send = async e => {
    e.preventDefault();
    const { row, errors: found } = checkStory(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    // Bots fill every field, including the hidden one: thank them and send nothing.
    if (trap) { setState('sent'); return; }
    setState('sending');
    try {
      await submitStory(row);
      setState('sent');
    } catch {
      setState('failed');
    }
  };

  if (state === 'sent') {
    return (
      <section className="card story-form sent" role="status">
        <p className="refer-emoji" aria-hidden="true">💛</p>
        <h2>Thank you, and congratulations!</h2>
        <p className="muted">Your story will appear here once it's been reviewed.</p>
      </section>
    );
  }

  return (
    <form className="card form story-form" onSubmit={send} noValidate>
      <h2>Share your story</h2>
      <p className="muted small">
        Stories are public once reviewed. Please don't include your surname, phone number or email.
      </p>
      <div className="grid-2">
        <Field label="First name (optional)" error={errors.first_name} hint="Leave empty to appear as Anonymous.">
          <input value={form.first_name} onChange={set('first_name')} maxLength={40} autoComplete="given-name" />
        </Field>
        <Field label="Your new role (optional)" error={errors.role} hint="For example: Data Analyst">
          <input value={form.role} onChange={set('role')} maxLength={80} autoComplete="off" />
        </Field>
      </div>
      <Field label="Your story" error={errors.story} hint={`${form.story.trim().length}/${STORY_MAX}`}>
        <textarea rows={5} value={form.story} onChange={set('story')} maxLength={STORY_MAX + 50}
          placeholder="How did JobDrop help? What would you tell someone still searching?" />
      </Field>
      <div className="hp" aria-hidden="true">
        <label>Website<input tabIndex={-1} autoComplete="off" value={trap} onChange={e => setTrap(e.target.value)} /></label>
      </div>
      <label className={errors.consent ? 'check has-error' : 'check'}>
        <input type="checkbox" checked={form.consent} onChange={set('consent')} />
        <span>JobDrop may show my story with my first name (or as Anonymous).</span>
      </label>
      {errors.consent && <small className="field-error">{errors.consent}</small>}
      {state === 'failed' && <p className="form-error" role="alert">Couldn't send it right now. Please try again in a little while.</p>}
      <button type="submit" className="button" disabled={state === 'sending'}>
        {state === 'sending' ? 'Sending…' : 'Send my story'}
      </button>
    </form>
  );
}
