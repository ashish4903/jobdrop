import { useEffect, useState } from 'react';
import Link from '../components/Link.jsx';
import { navigate } from '../lib/router.js';
import { posterUrl } from '../lib/api.js';
import { clearJobsCache } from '../lib/useJobs.js';
import { CATEGORIES, EXPERIENCE, JOB_TYPES, WORK_MODES, today } from '../lib/jobs.js';
import { EMPTY_FORM, checkForm, formFromJob, mergeParsed } from '../lib/jobForm.js';
import { parsePost } from '../lib/parsePost.js';
import { clearShared, peekShared } from '../lib/shareTarget.js';
import { BOARDS, clearRole, formFromRole, peekRole } from '../lib/feeds.js';
import {
  createJob, deleteJob, deleteSubmission, findDuplicates, getJob, getSubmission, removePoster, updateJob, uploadPoster,
} from './adminApi.js';
import { compressImage } from './compressImage.js';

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

function Choice({ label, name, value, options, onChange }) {
  return (
    <Field label={label}>
      <select name={name} value={value} onChange={onChange}>
        {Object.entries(options).map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </Field>
  );
}

// Fills a new form from a post's text: what "Fill the form" does, used for shared posts.
function prefill(text, link) {
  const parsed = parsePost(text);
  const next = mergeParsed(EMPTY_FORM, parsed);
  if (link && !next.apply_url && !next.source_url) next.source_url = link;
  return { next, filled: { count: Object.keys(next).filter(k => next[k] !== EMPTY_FORM[k]).length, phones: parsed.phones || [] } };
}

export default function JobForm({ id, from, fromApp = false, feedKey }) {
  const editing = Boolean(id);
  // A role picked under Company feeds (see AdminFeeds): read once, cleared after publishing.
  const [feedRole] = useState(() => (!editing && !from && feedKey ? peekRole(feedKey) : null));
  // Shared from another app on this phone (see ShareJob): read once, cleared after publishing.
  const [appPost] = useState(() => {
    const post = !editing && !from && fromApp ? peekShared() : null;
    if (!post) return null;
    const text = [post.note, post.url].filter(Boolean).join('\n');
    return { text, url: post.url, ...prefill(text, post.url) };
  });
  const [form, setForm] = useState(() => (appPost ? appPost.next : feedRole ? formFromRole(feedRole) : EMPTY_FORM));
  const [original, setOriginal] = useState(null);
  const [loading, setLoading] = useState(editing || Boolean(from));
  const [shared, setShared] = useState(null); // the visitor's shared job this form started from
  const [sharedError, setSharedError] = useState('');
  const [paste, setPaste] = useState(appPost ? appPost.text : '');
  const [filled, setFilled] = useState(appPost ? appPost.filled : null);
  const [errors, setErrors] = useState({});
  const [poster, setPoster] = useState(null); // { blob, preview } for a new image
  const [posterError, setPosterError] = useState('');
  const [dupes, setDupes] = useState(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState('');

  useEffect(() => {
    if (!editing) return;
    getJob(id)
      .then(job => {
        if (!job) setFailure('This job no longer exists.');
        else {
          setOriginal(job);
          setForm(formFromJob(job));
        }
      })
      .catch(e => setFailure(e.message))
      .finally(() => setLoading(false));
  }, [editing, id]);

  // "Add as job" from a shared job: fill the form from its link and note.
  useEffect(() => {
    if (editing || !from) return;
    getSubmission(from)
      .then(sub => {
        if (!sub) { setSharedError('This shared job was already handled or dismissed.'); return; }
        setShared(sub);
        const text = [sub.note, sub.url].filter(Boolean).join('\n');
        const { next, filled: found } = prefill(text, sub.url);
        if (sub.credit && sub.first_name) next.shared_by = sub.first_name;
        setForm(next);
        setPaste(text);
        setFilled(found);
      })
      .catch(e => setSharedError(e.message))
      .finally(() => setLoading(false));
  }, [editing, from]);

  useEffect(() => () => poster && URL.revokeObjectURL(poster.preview), [poster]);

  const set = e => {
    const { name, value } = e.target;
    setForm(f => ({ ...f, [name]: value }));
    setDupes(null);
    // A fixed field drops its error message right away.
    setErrors(errs => {
      const next = { ...errs };
      delete next[name];
      // "Add at least one way to apply" sits on the apply link but any of these fixes it.
      if (['apply_email', 'source_url'].includes(name) && value.trim()) delete next.apply_url;
      return next;
    });
  };

  const fill = () => {
    const parsed = parsePost(paste);
    const next = mergeParsed(form, parsed);
    const changed = Object.keys(next).filter(k => next[k] !== form[k]);
    setForm(next);
    setErrors(errs => Object.fromEntries(Object.entries(errs).filter(([k]) => !changed.includes(k) && !(k === 'apply_url' && (next.apply_email || next.source_url)))));
    setFilled({ count: changed.length, phones: parsed.phones || [] });
  };

  const pickPoster = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPosterError('');
    try {
      const blob = await compressImage(file);
      setPoster({ blob, preview: URL.createObjectURL(blob) });
    } catch (err) {
      setPosterError(err.message);
    }
  };

  const removeCurrentPoster = () => {
    setPoster(null);
    setForm(f => ({ ...f, poster_path: '' }));
  };

  const save = async (e, { skipDupes = false } = {}) => {
    e?.preventDefault();
    setFailure('');
    const { row, errors: found } = checkForm(form, editing ? '' : today());
    setErrors(found);
    if (Object.keys(found).length) {
      document.querySelector('.has-error input, .has-error select, .has-error textarea')?.focus();
      return;
    }
    setSaving(true);
    let uploaded = '';
    try {
      const linksChanged = !original || row.apply_url !== original.apply_url || row.source_url !== original.source_url;
      if (!skipDupes && linksChanged) {
        const found = await findDuplicates(row, id);
        if (found.length) {
          setDupes(found);
          setSaving(false);
          return;
        }
      }
      if (poster) row.poster_path = uploaded = await uploadPoster(poster.blob);
      if (feedRole && !editing) row.feed_key = feedRole.key;
      const saved = editing ? await updateJob(id, row) : await createJob(row);
      // The old poster is removed only after the job no longer points to it.
      // The shared job is done once it's published.
      if (shared) await deleteSubmission(shared.id).catch(() => {});
      if (appPost) clearShared();
      if (feedRole) clearRole();
      if (original?.poster_path && original.poster_path !== saved.poster_path) {
        await removePoster(original.poster_path).catch(() => {});
      }
      clearJobsCache();
      navigate(editing ? '/admin' : `/admin?done=${saved.id}`);
    } catch (err) {
      // Don't leave an unused image behind if saving the job failed.
      if (uploaded) removePoster(uploaded).catch(() => {});
      setFailure(/jobs_feed_key/.test(err.message) ? 'This role from the company feed is already on JobDrop.' : err.message);
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete "${original.title}"? This can't be undone. To hide it but keep it, close it instead.`)) return;
    setSaving(true);
    try {
      await deleteJob(original);
      clearJobsCache();
      navigate('/admin');
    } catch (err) {
      setFailure(err.message);
      setSaving(false);
    }
  };

  if (loading) return <p className="muted">Loading…</p>;
  if (editing && !original) {
    return (
      <section className="card narrow">
        <p className="form-error">{failure}</p>
        <Link to="/admin">Back to your jobs</Link>
      </section>
    );
  }

  const currentPoster = poster?.preview || posterUrl(form.poster_path);

  return (
    <section className="admin">
      <Link to="/admin" className="back">← Your jobs</Link>
      <h1>{editing ? 'Edit job' : 'Add a job'}</h1>
      {shared && (
        <p className="note" role="status">
          From a shared job{shared.first_name ? ` by ${shared.first_name}` : ''}:{' '}
          <a href={shared.url} target="_blank" rel="noopener noreferrer nofollow">open the link</a> and check it's real and still open before publishing.
        </p>
      )}
      {sharedError && <p className="form-error" role="alert">{sharedError}</p>}
      {appPost && (
        <p className="note" role="status">
          Shared from another app.{' '}
          {appPost.url
            ? <><a href={appPost.url} target="_blank" rel="noopener noreferrer nofollow">Open the post</a>, copy its text into the box below if the form needs more, and check it's still open before publishing.</>
            : 'Check the details against the post before publishing.'}
        </p>
      )}
      {feedRole && (
        <p className="note" role="status">
          From {feedRole.company || 'the company'}'s job board ({BOARDS[feedRole.key.split(':')[0]]}).{' '}
          <a href={feedRole.url} target="_blank" rel="noopener noreferrer nofollow">Open the posting</a> to check the details,
          and add the LinkedIn post link if the company shared one.
        </p>
      )}
      {feedKey && !feedRole && !editing && (
        <p className="form-error" role="alert">This role isn't loaded any more. Go back to Company feeds and pick it again.</p>
      )}

      {!editing && (
        <div className="card paste">
          <Field label="Paste the post" hint="Paste the text of the LinkedIn post. The form below is filled in for you to check.">
            <textarea rows={6} value={paste} onChange={e => setPaste(e.target.value)} placeholder="We're hiring! Role: … Location: … Apply: https://…" />
          </Field>
          <button type="button" className="button ghost" onClick={fill} disabled={!paste.trim()}>Fill the form</button>
          {filled && (
            <p className="note" role="status">
              {filled.count ? `Filled ${filled.count} ${filled.count === 1 ? 'field' : 'fields'}. Check each one before publishing.` : 'Nothing new found. Fill the fields below.'}
            </p>
          )}
          {filled?.phones.length > 0 && (
            <p className="note warn" role="alert">
              The post has phone numbers ({filled.phones.join(', ')}). Remove them from the description
              unless the person asked to be called.
            </p>
          )}
        </div>
      )}

      <form className="card form" onSubmit={save} noValidate>
        <Field label="Original post link (LinkedIn)" error={errors.source_url} hint="Open the post on LinkedIn, tap Share > Copy link, and paste it here.">
          <input name="source_url" type="url" inputMode="url" value={form.source_url} onChange={set} placeholder="https://www.linkedin.com/posts/…" />
        </Field>
        <Field label="Job title" error={errors.title} required>
          <input name="title" value={form.title} onChange={set} maxLength={140} />
        </Field>
        <Field label="Company" error={errors.company} required>
          <input name="company" value={form.company} onChange={set} maxLength={120} />
        </Field>
        <Field label="Location" error={errors.location} hint="City, or several separated by commas.">
          <input name="location" value={form.location} onChange={set} maxLength={120} />
        </Field>
        <div className="grid-2">
          <Choice label="Job type" name="job_type" value={form.job_type} options={JOB_TYPES} onChange={set} />
          <Choice label="Work mode" name="work_mode" value={form.work_mode} options={WORK_MODES} onChange={set} />
          <Choice label="Experience" name="experience" value={form.experience} options={EXPERIENCE} onChange={set} />
          <Choice label="Field" name="category" value={form.category} options={CATEGORIES} onChange={set} />
        </div>
        <Field label="Skills" error={errors.skills} hint="Separated by commas.">
          <input name="skills" value={form.skills} onChange={set} />
        </Field>
        <Field label="Apply link" error={errors.apply_url} hint="The company's careers page or application form.">
          <input name="apply_url" type="url" inputMode="url" value={form.apply_url} onChange={set} placeholder="https://…" />
        </Field>
        <Field label="Apply by email" error={errors.apply_email}>
          <input name="apply_email" type="email" inputMode="email" value={form.apply_email} onChange={set} />
        </Field>
        <Field label="Last date to apply" error={errors.last_date} hint="Leave empty to keep it open for 30 days.">
          <input name="last_date" type="date" value={form.last_date} min={editing ? undefined : today()} onChange={set} />
        </Field>
        <Field label="Shared by (optional)" error={errors.shared_by} hint={'First name only. Shown on the job as "Shared by …".'}>
          <input name="shared_by" value={form.shared_by} onChange={set} maxLength={40} />
        </Field>
        <Field label="Description" error={errors.description}>
          <textarea name="description" rows={8} value={form.description} onChange={set} maxLength={8000} />
        </Field>

        <div className="field">
          <span>Hiring poster (optional)</span>
          <small className="muted">Only the company's own hiring poster. It's resized and shrunk before upload.</small>
          {currentPoster && <img className="poster-preview" src={currentPoster} alt="Poster preview" />}
          <div className="row-actions">
            <label className="button small ghost file-button">
              {currentPoster ? 'Replace image' : 'Choose image'}
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={pickPoster} />
            </label>
            {currentPoster && <button type="button" className="button small ghost" onClick={removeCurrentPoster}>Remove image</button>}
          </div>
          {posterError && <small className="field-error">{posterError}</small>}
        </div>

        {editing && <Choice label="Status" name="status" value={form.status} options={{ published: 'Open', closed: 'Closed (hidden)' }} onChange={set} />}

        {dupes && (
          <div className="note warn" role="alert">
            <p><strong>This may already be posted:</strong></p>
            <ul>
              {dupes.map(d => (
                <li key={d.id}><Link to={`/admin?edit=${d.id}`}>{d.title}</Link> at {d.company}{d.status === 'closed' ? ' (closed)' : ''}</li>
              ))}
            </ul>
            <button type="button" className="button small" onClick={e => save(e, { skipDupes: true })} disabled={saving}>
              {editing ? 'Save anyway' : 'Publish anyway'}
            </button>
          </div>
        )}

        {Object.keys(errors).length > 0 && <p className="form-error" role="alert">Fix the highlighted fields.</p>}
        {failure && <p className="form-error" role="alert">Couldn't save: {failure}</p>}

        <div className="form-actions">
          <button className="button" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Publish'}</button>
          {editing && <button type="button" className="button danger" onClick={remove} disabled={saving}>Delete</button>}
        </div>
      </form>
    </section>
  );
}
