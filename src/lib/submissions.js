// "Share a job": checks that mirror the database rules in supabase/schema.sql.

export const NOTE_MAX = 3000;

const FIRST_NAME = /^[^0-9@\s]{1,40}$/;
const PHONE = /(\d[\s().-]*){10,}/;
const LINKS = /https?:\/\/\S+/g;

export const EMPTY_SHARE = { url: '', note: '', first_name: '', credit: false };

/** An https link without tracking parameters or #fragment, or '' if it isn't a usable link. */
export function cleanLink(value) {
  const raw = String(value || '').trim();
  if (!raw || /\s/.test(raw)) return '';
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || !u.hostname.includes('.')) return '';
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_|rcm$|trk$|trackingId$|refId$|fbclid$|gclid$)/i.test(key)) u.searchParams.delete(key);
    }
    u.hash = '';
    const out = u.href;
    return out.length <= 2000 ? out : '';
  } catch {
    return '';
  }
}

/** Phone numbers in the note (links are ignored, since they often contain long ids). */
export const hasPhone = text => PHONE.test(String(text || '').replace(LINKS, ' '));

/** -> { row, errors } */
export function checkShare(form) {
  const errors = {};
  const url = cleanLink(form.url);
  const note = String(form.note || '').trim();
  const first_name = String(form.first_name || '').trim();

  if (!String(form.url || '').trim()) errors.url = 'Paste the link to the job post or the company careers page.';
  else if (!url) errors.url = 'Use the full link, starting with https://';

  if (note.length > NOTE_MAX) errors.note = `Please keep it under ${NOTE_MAX.toLocaleString('en-IN')} characters.`;
  else if (hasPhone(note)) errors.note = 'Please remove phone numbers. Apply links and HR emails are fine.';

  if (first_name && !FIRST_NAME.test(first_name)) errors.first_name = 'Just your first name: one word, no numbers.';
  const credit = Boolean(form.credit && first_name);

  return { row: { url, note: note || null, first_name: first_name || null, credit }, errors };
}
