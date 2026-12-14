// One automatic run over every followed company, as the feed bot: read each job board, save the
// roles in its places for review, publish new roles of companies set to publish automatically, and
// close jobs whose role the company has taken down. Companies' own careers pages are read by site.js. `db` is the bot's handful of database calls
// (see run.js), so this file has no network setup of its own and is easy to test.
import { FeedError, fetchFeed, inPlaces } from '../../api/_lib/feeds.js';
import { formFromRole } from '../../src/lib/feeds.js';
import { checkForm } from '../../src/lib/jobForm.js';
import { today } from '../../src/lib/jobs.js';
import { aiSummary } from './ai.js';
import { fetchSite, makeFetcher, makeRenderer } from './site.js';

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

// Page-rule roles carry the top of their page in `places`, so a role without a "Location" label is
// still matched where the site shows it.
const wanted = (r, places) => inPlaces(r, places);

/**
 * site: options for careers sites, for tests: { fetcher, renderer, limits }. By default pages are
 * fetched politely with fetchImpl and scripted pages open in headless Chromium when it's installed.
 * ai: the free AI reader from ai.js (makeAi), or null to read careers pages by rules only.
 */
export async function harvest({ db, fetchImpl = fetch, now = new Date(), log = () => {}, site = {}, ai = null }) {
  const report = { companies: [], published: [], skipped: [], closed: 0, ai };
  const sources = await db.sources();
  const byId = new Map(sources.map(s => [s.id, s]));
  const fetcher = site.fetcher || makeFetcher({ fetchImpl });
  const renderer = site.renderer === undefined ? makeRenderer({ log }) : site.renderer;

  try {
    for (const source of sources) {
      const started = Date.now();
      try {
        let roles;
        let keys;
        let complete;
        let stats = null;
        if (source.ats === 'site') {
          const read = await fetchSite(source, { fetcher, renderer, ai, now, limits: site.limits });
          ({ roles, keys, complete, stats } = read);
          // Remember pages that aren't roles to save, so the next runs don't open them again.
          const outside = roles.filter(r => !wanted(r, source.places)).map(r => r.key);
          const remember = new Set([...Object.keys(source.known || {}), ...read.notJobs, ...outside]);
          await db.siteSeen(source.id, keys.filter(k => remember.has(k)).slice(0, MAX_KEYS));
        } else {
          ({ roles, complete } = await fetchFeed(source.ats, source.slug, {
            fetchImpl, places: source.places, now, details: DETAILS, budgetMs: BUDGET_MS,
          }));
          keys = roles.map(r => r.key);
        }
        const mine = roles
          .filter(r => wanted(r, source.places))
          .sort((a, b) => String(b.posted).localeCompare(String(a.posted)))
          .slice(0, MAX_SAVED)
          .map(r => {
            const out = { ...r, method: r.method || 'api' };
            delete out.places;
            return out;
          });
        const whole = complete && keys.length <= MAX_KEYS;
        const saved = await db.save(source.id, mine, keys.slice(0, MAX_KEYS), whole, null);
        report.companies.push({
          company: source.company, site: source.ats === 'site', ok: true, total: keys.length, saved, complete: whole, stats, ms: Date.now() - started,
        });
      } catch (e) {
        const what = source.ats === 'site' ? 'careers page' : 'job board';
        const message = e instanceof FeedError ? e.message : `Couldn't check the ${what} (${String(e?.message || e).slice(0, 200)}).`;
        await db.save(source.id, [], [], false, message).catch(err => log(`could not record the failure: ${err.message}`));
        report.companies.push({ company: source.company, site: source.ats === 'site', ok: false, error: message, ms: Date.now() - started });
      }
      log(`${source.company}: done`);
    }
  } finally {
    await renderer?.close();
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
    const s = c.stats;
    const result = !c.ok ? `Failed: ${c.error}`
      : s ? `${c.saved} new in your places · ${c.total} job pages on the site · read ${s.read} (${s.jsonld} with job data, `
        + `${s.page} by page rules${s.ai ? `, ${s.ai} by AI` : ''}${s.rendered ? `, ${s.rendered} in the browser` : ''})`
        + `${s.aiInline ? ` · ${s.aiInline} listed on the page itself (found by AI)` : ''}${s.waiting ? ` · ${s.waiting} left for the next run` : ''}`
        + `${s.gone ? ` · ${s.gone} taken down` : ''}${c.complete ? '' : ' (partial list)'}`
      : `${c.saved} in your places of ${c.total} on the board${c.complete ? '' : ' (partial list)'}`;
    lines.push(`| ${cell(c.company)} | ${cell(result)} |`);
  }
  if (!report.companies.length) lines.push('| (none) | No companies are followed, or all are paused. |');
  lines.push('', `Published automatically: ${report.published.length}`);
  for (const p of report.published) lines.push(`- ${cell(p.title)} at ${cell(p.company)}`);
  if (report.skipped.length) {
    lines.push('', `Left for review: ${report.skipped.length}`);
    for (const s of report.skipped) lines.push(`- ${cell(s.title)} at ${cell(s.company)}: ${cell(s.why)}`);
  }
  lines.push('', `Closed (taken down by the company): ${report.closed}`);
  if (report.companies.some(c => c.site)) lines.push('', aiSummary(report.ai));
  lines.push('');
  return lines.join('\n');
}
