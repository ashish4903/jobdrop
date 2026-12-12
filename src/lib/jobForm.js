// The admin job form: empty values, loading a job into the form, and checking
// the form before saving. The checks mirror supabase/schema.sql so mistakes
// are shown next to the field instead of as a database error.
import { CATEGORIES, EXPERIENCE, JOB_TYPES, WORK_MODES, safeUrl } from './jobs.js';

export const EMPTY_FORM = {
  title: '', company: '', location: '', job_type: 'full-time', work_mode: 'onsite', experience: 'fresher',
  category: 'other', skills: '', description: '', apply_url: '', apply_email: '', source_url: '',
  last_date: '', status: 'published', poster_path: '', shared_by: '',
};

export function formFromJob(job) {
  const form = { ...EMPTY_FORM };
  for (const k of Object.keys(EMPTY_FORM)) if (job[k] != null) form[k] = job[k];
  form.skills = (job.skills || []).join(', ');
  return form;
}

/** Fills empty form fields from parsePost() results; never overwrites what the admin typed. */
export function mergeParsed(form, parsed) {
  const next = { ...form };
  const isDefault = k => form[k] === EMPTY_FORM[k];
  for (const k of ['title', 'company', 'location', 'apply_url', 'apply_email', 'source_url', 'last_date', 'description']) {
    if (parsed[k] && !form[k]) next[k] = parsed[k];
  }
  for (const k of ['job_type', 'work_mode', 'experience', 'category']) {
    if (parsed[k] && isDefault(k)) next[k] = parsed[k];
  }
  if (parsed.skills?.length && !form.skills) next.skills = parsed.skills.join(', ');
  return next;
}

const EMAIL = /^[^@\s?&]+@[^@\s?&]+\.[a-z]{2,}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const splitSkills = s =>
  [...new Set(String(s).split(',').map(x => x.trim()).filter(Boolean))];

/** { row, errors }: row is ready for the database when errors is empty. */
export function checkForm(form, today = '') {
  const errors = {};
  const text = k => String(form[k] ?? '').trim();

  const title = text('title');
  const company = text('company');
  if (title.length < 2) errors.title = 'Add the job title.';
  else if (title.length > 140) errors.title = 'Keep the title under 140 characters.';
  if (!company) errors.company = 'Add the company name.';
  else if (company.length > 120) errors.company = 'Keep the company name under 120 characters.';
  if (text('location').length > 120) errors.location = 'Keep the location under 120 characters.';

  if (!JOB_TYPES[form.job_type]) errors.job_type = 'Pick a job type.';
  if (!WORK_MODES[form.work_mode]) errors.work_mode = 'Pick a work mode.';
  if (!EXPERIENCE[form.experience]) errors.experience = 'Pick an experience level.';
  if (!CATEGORIES[form.category]) errors.category = 'Pick a field.';

  const skills = splitSkills(form.skills);
  if (skills.length > 20) errors.skills = 'At most 20 skills.';
  else if (skills.some(s => s.length > 40)) errors.skills = 'Each skill must be under 40 characters.';

  if (text('description').length > 8000) errors.description = 'Keep the description under 8,000 characters.';

  const link = (k, label) => {
    const v = text(k);
    if (!v) return null;
    if (!safeUrl(v) || /\s/.test(v)) { errors[k] = `${label} must start with https://`; return null; }
    if (v.length > 2000) { errors[k] = `${label} is too long.`; return null; }
    return v;
  };
  const apply_url = link('apply_url', 'Apply link');
  const source_url = link('source_url', 'Original post link');

  const email = text('apply_email');
  if (email && (!EMAIL.test(email) || email.length > 254)) errors.apply_email = 'Enter a valid email address.';
  const apply_email = email && !errors.apply_email ? email : null;

  if (!text('apply_url') && !email && !text('source_url')) {
    errors.apply_url = 'Add at least one way to apply: a link, an email or the original post.';
  }

  const last = text('last_date');
  if (last && !DATE.test(last)) errors.last_date = 'Pick a date.';
  else if (last && today && last < today) errors.last_date = 'This date has already passed.';

  if (!['published', 'closed'].includes(form.status)) errors.status = 'Pick a status.';

  const shared_by = text('shared_by');
  if (shared_by && !/^[^0-9@\s]{1,40}$/.test(shared_by)) errors.shared_by = 'First name only: one word, no numbers.';

  const row = {
    title, company, location: text('location'),
    job_type: form.job_type, work_mode: form.work_mode, experience: form.experience, category: form.category,
    skills, description: text('description'),
    apply_url, apply_email, source_url,
    last_date: last || null, status: form.status, poster_path: text('poster_path') || null,
    shared_by: shared_by || null,
  };
  return { row, errors };
}
