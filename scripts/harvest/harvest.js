// One automatic run over every followed company, as the feed bot: read each job board, save the
// roles in its places for review, publish new roles of companies set to publish automatically, and
// close jobs whose role the company has taken down. `db` is the bot's handful of database calls
// (see run.js), so this file has no network setup of its own and is easy to test.
import { FeedError, fetchFeed, inPlaces } from '../../api/_lib/feeds.js';
import { formFromRole } from '../../src/lib/feeds.js';
import { checkForm } from '../../src/lib/jobForm.js';
import { today } from '../../src/lib/jobs.js';

export const MAX_SAVED = 500; // roles in your places kept per company
export const MAX_KEYS = 5000; // keys of every role on a board, to spot removed roles
const DETAILS = 60; // Workday roles per company that get their full description
const BUDGET_MS = 120000; // per company

/** The job row to publish for a saved role, or { errors } if it wouldn't pass the job form's checks. */
export function jobFromRole(role, company, now = new Date()) {
  const form = formFromRole({ ...role, key: role.feed_key, company: role.company || company });
  form.title = form.title.slice(0, 140);
  form.location = form.location.slice(0, 120);
  const { row, errors } = checkForm(form, today(now));
  return Object.keys(errors).length ? { errors } : { row };
}

export async function harvest({ db, fetchImpl = fetch, now = new Date(), log = () => {} }) {
  const report = { companies: [], published: [], skipped: [], closed: 0 };
  const sources = await db.sources();
  const byId = new Map(sources.map(s => [s.id, s]));

  for (const source of sources) {
    const started = Date.now();
    try {
      const { roles, complete } = await fetchFeed(source.ats, source.slug, {
        fetchImpl, places: source.places, now, details: DETAILS, budgetMs: BUDGET_MS,
      });
      const mine = roles
        .filter(r => inPlaces(r, source.places))
        .sort((a, b) => String(b.posted).localeCompare(String(a.posted)))
        .slice(0, MAX_SAVED)
        .map(r => {
          const out = { ...r, method: 'api' };
          delete out.places;
          return out;
        });
      const keys = roles.map(r => r.key);
      const whole = complete && keys.length <= MAX_KEYS;
      const saved = await db.save(source.id, mine, keys.slice(0, MAX_KEYS), whole, null);
      report.companies.push({ company: source.company, ok: true, total: roles.length, saved, complete: whole, ms: Date.now() - started });
    } catch (e) {
      const message = e instanceof FeedError ? e.message : `Couldn't check the job board (${String(e?.message || e).slice(0, 200)}).`;
      await db.save(source.id, [], [], false, message).catch(err => log(`could not record the failure: ${err.message}`));
      report.companies.push({ company: source.company, ok: false, error: message, ms: Date.now() - started });
    }
    log(`${source.company}: done`);
  }

  for (const role of await db.toPublish()) {
    const company = byId.get(role.source_id)?.company || '';
    const { row, errors } = jobFromRole(role, company, now);
    if (!row) {
      report.skipped.push({ title: role.title, company, why: Object.values(errors).join(' ') });
      continue;
    }
    try {
      await db.publish(role.feed_key, row);
      report.published.push({ title: row.title, company: row.company });
    } catch (e) {
      report.skipped.push({ title: role.title, company, why: e.message });
    }
  }

  report.closed = await db.closeGone();
  return report;
}

const cell = s => String(s ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ');

/** The run as Markdown, for the GitHub Actions job summary. */
export function summary(report) {
  const lines = ['## Company feeds', '', '| Company | Result |', '| --- | --- |'];
  for (const c of report.companies) {
    const result = c.ok
      ? `${c.saved} in your places of ${c.total} on the board${c.complete ? '' : ' (partial list)'}`
      : `Failed: ${c.error}`;
    lines.push(`| ${cell(c.company)} | ${cell(result)} |`);
  }
  if (!report.companies.length) lines.push('| (none) | No companies are followed, or all are paused. |');
  lines.push('', `Published automatically: ${report.published.length}`);
  for (const p of report.published) lines.push(`- ${cell(p.title)} at ${cell(p.company)}`);
  if (report.skipped.length) {
    lines.push('', `Left for review: ${report.skipped.length}`);
    for (const s of report.skipped) lines.push(`- ${cell(s.title)} at ${cell(s.company)}: ${cell(s.why)}`);
  }
  lines.push('', `Closed (taken down by the company): ${report.closed}`, '');
  return lines.join('\n');
}
