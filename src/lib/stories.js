// Success stories: checks that mirror the database rules in supabase/schema.sql,
// so people get a friendly message instead of a server error.

export const STORY_MIN = 20;
export const STORY_MAX = 600;

const EMAIL = /[^@\s]+@[^@\s]+\.[a-z]{2,}/i;
const PHONE = /(\d[\s().-]*){10,}/;
const FIRST_NAME = /^[^0-9@\s]{1,40}$/;

export const EMPTY_STORY = { first_name: '', role: '', story: '', consent: false };

/** -> { row, errors }. `row` is what gets sent; empty optional fields become null. */
export function checkStory(form) {
  const first_name = String(form.first_name || '').trim();
  const role = String(form.role || '').trim().replace(/\s+/g, ' ');
  const story = String(form.story || '').trim();
  const errors = {};

  if (first_name && !FIRST_NAME.test(first_name)) errors.first_name = 'Just your first name: one word, no numbers.';
  if (role.length > 80) errors.role = 'Keep it under 80 characters.';
  if (story.length < STORY_MIN) errors.story = `Tell us a little more (at least ${STORY_MIN} characters).`;
  else if (story.length > STORY_MAX) errors.story = `Please keep it under ${STORY_MAX} characters.`;

  for (const [key, value] of [['first_name', first_name], ['role', role], ['story', story]]) {
    if (!errors[key] && (EMAIL.test(value) || PHONE.test(value))) {
      errors[key] = 'Please remove email addresses and phone numbers: stories are public.';
    }
  }
  if (form.consent !== true) errors.consent = 'Please tick this so we can show your story.';

  return { row: { first_name: first_name || null, role: role || null, story, consent: true }, errors };
}

export const storyName = s => s.first_name || 'Anonymous';

export const storyMonth = iso =>
  new Date(iso).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
