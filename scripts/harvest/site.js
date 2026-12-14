// Reads a company's own careers page (a 'site' source) during the automatic runs. No AI: every field
// comes from the company's pages.
//
// 1. Find job pages: links on the careers page (and its next pages), links in the page once it has
//    run its scripts in a headless browser when the plain page has none, and the site's sitemaps.
// 2. Read each new job page: its JobPosting data (JSON-LD, the format Google for Jobs reads) when it
//    has some ('jsonld'), otherwise page rules: the main heading as the title and the page's own
//    text as the description ('page'; these always wait for the admin's review).
// 3. Saved roles that are no longer linked are opened once more, and only count as taken down when
//    their page is gone or no longer a job.
//
// Polite by design: robots.txt is obeyed (for "JobDropBot" and "*"), at most one request per second
// per host, a named user agent, a cap on pages per run, and a site that blocks automated visits is
// left alone (no retries, no disguises). Only https pages on public host names are opened.
import { createHash } from 'node:crypto';
import { DESCRIPTION_MAX, FeedError, htmlToText } from '../../api/_lib/feeds.js';
import { checkPageUrl, readCapped } from '../../api/_lib/detect.js';
import { BOARDS, findBoards } from '../../src/lib/boards.js';
import { aiJobPage, aiListing, norm } from './aiPages.js';

export const AGENT = 'jobdropbot';
export const USER_AGENT = 'Mozilla/5.0 (compatible; JobDropBot/1.0; +https://jobdrop-rho.vercel.app)';
export const LIMITS = {
  pages: 150, // new job pages read per company per run (the rest wait for the next run)
  recheck: 20, // saved roles no longer linked, opened again per run
  listPages: 10, // careers-page pages followed through "Next"
  sitemaps: 10, // sitemap files read per company
  renders: 20, // pages opened in the headless browser per company
  links: 5000, // job pages kept track of per company
  gapMs: 1000, // between two requests to one host
  budgetMs: 240000, // per company
};
const TIMEOUT_MS = 15000;
export const RENDER_MS = { value: 60000 }; // per page in the headless browser
const HTML_BYTES = 2 * 1024 * 1024;
const XML_BYTES = 10 * 1024 * 1024;

const wait = ms => new Promise(done => setTimeout(done, ms));
const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const sha = s => createHash('sha1').update(s).digest('hex').slice(0, 16);

/** The feed key of a job page: site:<careers host>:<hash of its address>. */
export const keyOf = (slug, url) => `site:${slug}:${sha(url)}`;

// ---------- Addresses ----------

/** "careers.acme.co.in" -> "acme.co.in": job pages may sit on another subdomain of the same site. */
export function siteOf(host) {
  const parts = String(host).toLowerCase().split('.');
  const n = parts.length >= 3 && parts.at(-1).length === 2 && /^(co|com|org|net|ac|gov|edu|gen|firm|ind|ltd)$/.test(parts.at(-2)) ? 3 : 2;
  return parts.slice(-n).join('.');
}

const TRACKING = /^(utm_[a-z]+|gclid|fbclid|msclkid|mc_[a-z]+|_ga|ref|source|src)$/i;

/** A link on a page -> a tidy https address (no #part, no tracking parameters, no trailing /), or ''. */
export function normUrl(href, base) {
  let u;
  try {
    u = new URL(String(href || '').trim(), base);
  } catch {
    return '';
  }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return '';
  u.hash = '';
  for (const name of [...u.searchParams.keys()]) if (TRACKING.test(name)) u.searchParams.delete(name);
  if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, '');
  return u.href.length <= 2000 ? u.href : '';
}

// site: one site ("acme.com") or a list (a careers page that moved to another domain).
const sameSite = (url, site) => {
  try {
    return [].concat(site).includes(siteOf(new URL(url).hostname));
  } catch {
    return false;
  }
};

// A whole path part that names jobs ("/careers/", "/job-details/"), not a word inside a title.
const JOB_WORD = /^(jobs?|careers?|positions?|openings?|vacanc(y|ies)|requisitions?|roles?|postings?|opportunit(y|ies)|job-?details?|job-?posting|req)$/i;
// Articles about working there, not openings.
const NOT_JOBS_PART = /^(blogs?|insights?|news|articles?|stories|story|press|events?|resources?|podcasts?|videos?|webinars?|case-studies|magazine|people|life-at-[a-z0-9-]+)$/i;
const JOB_QUERY = /[?&](gh_jid|jobid|job_id|jid|jobreq|req_?id|requisition_?id|posting_?id)=[^&]+/i;
const ID_QUERY = /[?&](id|pid)=[^&]+/i;
// "/careers/<x>" is as often a page about working there as a job, so it needs an id to count.
const WEAK_WORD = /^(careers?|roles?|opportunit(y|ies))$/i;
const NOT_A_JOB = /^(search|login|log-in|signin|sign-in|signup|register|account|benefits|culture|life|teams?|departments?|locations?|faq|faqs|students|graduates|events|blog|news|press|privacy|terms|cookies?|alerts?|saved|talent-community|all|index|home|apply)$/i;
const FILE = /\.(pdf|jpe?g|png|gif|svg|webp|zip|docx?|xlsx?|pptx?|css|js|json|xml|txt|ics|mp4|mp3)$/i;

/** True if an address looks like one job's page on the company's site (not a list, search or about page). */
export function isJobLink(url, listing, site) {
  if (!url || url === listing || !sameSite(url, site)) return false;
  const u = new URL(url);
  const segs = u.pathname.split('/').filter(Boolean);
  const last = segs.at(-1) || '';
  if (FILE.test(last) || /[?&]page=/i.test(u.search) || segs.some(s => NOT_JOBS_PART.test(s))) return false;
  if (JOB_QUERY.test(u.search)) return true; // a job id in the address: /apply?gh_jid=123
  if (!segs.length || NOT_A_JOB.test(last)) return false;
  const word = segs.findIndex(s => JOB_WORD.test(s));
  if (word < 0) return false;
  if (ID_QUERY.test(u.search)) return true;
  // The page of one role: a part after the jobs word with an id (3+ digits), or a title (3+ words)
  // after a word that only means jobs ("/jobs/", "/positions/", "/job-details/").
  const after = segs.slice(word + 1);
  const titleOk = !WEAK_WORD.test(segs[word]);
  return after.some(s => /\d{3,}/.test(s) || (titleOk && s.split(/[-_]+/).filter(Boolean).length >= 3));
}

// ---------- robots.txt ----------

/** robots.txt -> { groups: [{ agents, rules: [{ allow, path }] }], sitemaps } */
export function parseRobots(text) {
  const groups = [];
  const sitemaps = [];
  let group = null;
  let lastWasAgent = false;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2].trim();
    if (field === 'sitemap') {
      if (value) sitemaps.push(value);
      continue;
    }
    if (field === 'user-agent') {
      if (!lastWasAgent) groups.push((group = { agents: [], rules: [] }));
      group.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (group && (field === 'allow' || field === 'disallow') && value) group.rules.push({ allow: field === 'allow', path: value });
  }
  return { groups, sitemaps };
}

// A robots.txt path: * is any run of characters, and a final $ means "ends here".
const ruleRegex = path => {
  const end = path.endsWith('$');
  const body = (end ? path.slice(0, -1) : path).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${body}${end ? '$' : ''}`);
};

/** May JobDropBot open this path (with its ?query)? Our own group wins over "*"; the longest rule wins. */
export function robotsAllows(robots, path) {
  if (robots.disallowAll) return false;
  const mine = robots.groups.filter(g => g.agents.some(a => a !== '*' && AGENT.startsWith(a)));
  const rules = (mine.length ? mine : robots.groups.filter(g => g.agents.includes('*'))).flatMap(g => g.rules);
  let best = null;
  for (const r of rules) {
    let hit;
    try {
      hit = ruleRegex(r.path).test(path);
    } catch {
      continue;
    }
    if (hit && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
  }
  return !best || best.allow;
}

// ---------- Fetching ----------

/**
 * One fetcher for a whole run, so the pause per host and robots.txt are shared between companies.
 * get(url, { kind }) never throws: -> { ok, status, url, body, robots, blocked, login }
 */
export function makeFetcher({ fetchImpl = fetch, gapMs = LIMITS.gapMs } = {}) {
  const last = new Map();
  const robotsCache = new Map();

  const pace = async host => {
    const left = (last.get(host) ?? -Infinity) + gapMs - Date.now();
    if (left > 0) await wait(left);
    last.set(host, Date.now());
  };

  const accept = { html: 'text/html,application/xhtml+xml', xml: 'application/xml,text/xml;q=0.9,*/*;q=0.5', text: 'text/plain,*/*;q=0.5' };
  const typeOk = { html: t => /text\/html|application\/xhtml\+xml/.test(t), xml: t => /xml|text\/plain/.test(t) || !t, text: () => true };

  // One request, following at most 3 redirects, each checked again.
  async function request(url, kind, checkRobots) {
    let u;
    try {
      u = checkPageUrl(url);
    } catch {
      return { ok: false, status: 0, url };
    }
    for (let hop = 0; hop <= 3; hop += 1) {
      if (checkRobots && !(await allowed(u.href))) return { ok: false, status: 0, url: u.href, robots: true };
      await pace(u.host);
      let res;
      try {
        res = await fetchImpl(u.href, {
          redirect: 'manual',
          headers: { 'User-Agent': USER_AGENT, Accept: accept[kind] },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        return { ok: false, status: 0, url: u.href };
      }
      if (res.headers.get('cf-mitigated')) return { ok: false, status: res.status, url: u.href, blocked: true };
      if (res.status >= 300 && res.status < 400) {
        const to = res.headers.get('location');
        if (!to) return { ok: false, status: res.status, url: u.href };
        try {
          u = checkPageUrl(new URL(to, u).href);
        } catch {
          return { ok: false, status: res.status, url: u.href };
        }
        continue;
      }
      if (res.status === 401) return { ok: false, status: 401, url: u.href, login: true };
      if (res.status === 403 || res.status === 429) return { ok: false, status: res.status, url: u.href, blocked: true };
      if (!res.ok) return { ok: false, status: res.status, url: u.href };
      const type = (res.headers.get('content-type') || '').toLowerCase();
      if (!typeOk[kind](type)) return { ok: false, status: 415, url: u.href };
      try {
        return { ok: true, status: res.status, url: u.href, body: await readCapped(res, kind === 'xml' ? XML_BYTES : HTML_BYTES) };
      } catch {
        return { ok: false, status: 0, url: u.href };
      }
    }
    return { ok: false, status: 310, url: u.href };
  }

  async function robots(origin) {
    if (!robotsCache.has(origin)) {
      robotsCache.set(origin, (async () => {
        const r = await request(`${origin}/robots.txt`, 'text', false);
        if (r.ok) return parseRobots(r.body.slice(0, 500000));
        // No robots.txt (4xx) means no rules; a server error or no answer means "keep out" (RFC 9309).
        if (r.status >= 400 && r.status < 500) return { groups: [], sitemaps: [] };
        return { groups: [], sitemaps: [], disallowAll: true };
      })());
    }
    return robotsCache.get(origin);
  }

  async function allowed(url) {
    const u = new URL(url);
    return robotsAllows(await robots(u.origin), u.pathname + u.search);
  }

  return { get: (url, { kind = 'html' } = {}) => request(url, kind, true), robots, allowed };
}

/**
 * Opens pages in headless Chromium (Playwright) for careers pages built by scripts. The browser starts
 * on first use; if Playwright or its browser isn't installed, html() just answers null.
 */
export function makeRenderer({ log = () => {} } = {}) {
  let browser = null;
  let context = null;
  let broken = false;
  return {
    async html(url) {
      if (broken) return null;
      try {
        if (!context) {
          const { chromium } = await import('playwright');
          browser = await chromium.launch();
          context = await browser.newContext({ userAgent: USER_AGENT });
          // Text and links are all that's needed.
          await context.route('**/*', route => (['image', 'media', 'font'].includes(route.request().resourceType()) ? route.abort() : route.continue()));
        }
      } catch (e) {
        broken = true;
        log(`headless browser unavailable: ${e.message}`);
        return null;
      }
      let page = null;
      const open = async () => {
        page = await context.newPage();
        const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        if (!res || res.status() >= 400 || res.headers()['cf-mitigated']) return null;
        await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
        const final = page.url();
        try {
          checkPageUrl(final);
        } catch {
          return null;
        }
        return { html: await page.content(), url: final };
      };
      // A hard limit, so one page that never settles can't hold up the run.
      let timer;
      const limit = new Promise(done => { timer = setTimeout(() => done(null), RENDER_MS.value); });
      try {
        return await Promise.race([open().catch(() => null), limit]);
      } finally {
        clearTimeout(timer);
        await page?.close().catch(() => {});
      }
    },
    async close() {
      await browser?.close().catch(() => {});
    },
  };
}

// ---------- Reading pages ----------

const unescapeAttr = s => htmlToText(s, 2000).replace(/\s+/g, '');

/** Every link on a page -> [{ url, text }] (tidy https addresses only). */
export function linksIn(html, base) {
  const out = [];
  const re = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(m[1]);
    if (!href) continue;
    const url = normUrl(unescapeAttr(href[1] ?? href[2] ?? href[3]), base);
    if (url) out.push({ url, text: clean(htmlToText(m[2], 300)), rel: /\brel\s*=\s*["']?[^"'>]*\bnext\b/i.test(m[1]) });
  }
  return out;
}

/** The careers page's next page, from rel="next" or a "Next" link. */
export function nextPage(html, base, site) {
  const link = /<link\b[^>]*\brel\s*=\s*["']?next\b[^>]*>/i.exec(html);
  const fromLink = link && /\bhref\s*=\s*["']([^"']+)["']/i.exec(link[0]);
  const candidates = [
    fromLink && normUrl(unescapeAttr(fromLink[1]), base),
    ...linksIn(html, base).filter(l => l.rel || /^(next( page)?|›|»|>)$/i.test(l.text)).map(l => l.url),
  ];
  return candidates.find(u => u && u !== normUrl(base, base) && sameSite(u, site)) || '';
}

const isPosting = node => [].concat(node?.['@type'] || []).some(t => /^(schema:|https?:\/\/schema\.org\/)?JobPosting$/i.test(String(t)));

/** Every JobPosting in a page's JSON-LD (single, lists, @graph, ItemList). */
export function jobPostings(html) {
  const found = [];
  const walk = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 6) return;
    if (Array.isArray(node)) return node.forEach(n => walk(n, depth + 1));
    if (isPosting(node)) found.push(node);
    for (const key of ['@graph', 'itemListElement', 'item', 'mainEntity', 'hasPart']) if (node[key]) walk(node[key], depth + 1);
  };
  const re = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    const raw = m[1].trim().replace(/^<!--|-->$/g, '').replace(/^\/\/\s*<!\[CDATA\[|\/\/\s*\]\]>$/g, '').trim();
    try {
      walk(JSON.parse(raw));
    } catch {
      try {
        walk(JSON.parse(raw.replace(/[\r\n\t]+/g, ' '))); // raw new lines inside strings
      } catch { /* not readable: ignored */ }
    }
  }
  return found;
}

const nameOf = v => clean(typeof v === 'string' ? v : v?.name);
const day = value => {
  const d = new Date(String(value || ''));
  return value && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : '';
};

function placeOf(loc) {
  const a = loc?.address ?? loc;
  if (typeof a === 'string') return clean(a);
  const parts = [a?.addressLocality, a?.addressRegion, nameOf(a?.addressCountry)].map(clean).filter(Boolean);
  return [...new Set(parts)].join(', ') || nameOf(loc);
}

/** A JobPosting -> a role (without key), { expired: true }, or null if it has no title. */
export function postingRole(p, pageUrl, now = new Date()) {
  const title = clean(htmlToText(p.title || p.name, 300));
  if (!title) return null;
  const until = new Date(String(p.validThrough || ''));
  if (p.validThrough && !Number.isNaN(until.getTime()) && until < now) return { expired: true };
  const places = [...new Set([].concat(p.jobLocation || []).map(placeOf).filter(Boolean))];
  const anywhere = [].concat(p.applicantLocationRequirements || []).map(nameOf).filter(Boolean);
  const remote = [].concat(p.jobLocationType || []).some(t => /telecommute/i.test(t)) || places.some(x => /remote/i.test(x));
  const location = (places.join(' · ') || (remote ? ['Remote', ...anywhere].join(', ') : '')).slice(0, 200);
  return {
    title: title.slice(0, 120),
    company: nameOf(p.hiringOrganization).slice(0, 80),
    location,
    places: clean([location, ...anywhere].join(' · ')).toLowerCase().slice(0, 600),
    remote,
    type: [].concat(p.employmentType || []).map(t => clean(String(t).replace(/_/g, ' ')).toLowerCase())
      .map(t => t.charAt(0).toUpperCase() + t.slice(1)).join(', ').slice(0, 60),
    url: pageUrl,
    apply_url: pageUrl,
    posted: day(p.datePosted),
    description: htmlToText(p.description, DESCRIPTION_MAX),
    method: 'jsonld',
  };
}

// Headings of list and error pages ("Careers", "Jobs at Acme", "Join our team"), as the whole heading.
const GENERIC_TITLE = /^(careers?|jobs?|job search|search jobs|open (positions|roles|jobs)|current openings|join (us|our team)|work with us|page not found|not found|404|error|home)( (at|with) .{1,60})?[.!]?$/i;
const JOB_SIGNS = [
  /responsibilit/i, /requirement|qualification/i, /about the (role|job|position)|job description|role overview|position summary/i,
  /what you('|’)ll (do|bring)|you will\b/i, /\bskills\b/i, /\bexperience\b/i,
];
const APPLY = /^(apply|apply now|apply (for|to) this (job|role|position|opening)|apply online|submit (your )?application)\b.{0,20}$/i;
const strip = (html, tags) => tags.reduce((s, t) => s.replace(new RegExp(`<${t}\\b[\\s\\S]*?<\\/${t}>`, 'gi'), ' '), html);
const firstMatch = (html, re) => re.exec(html)?.[1] || '';

/** A page's own main text: <main>, <article> or <body>, without menus, header, footer and forms. */
export function mainText(html, max = DESCRIPTION_MAX) {
  const body = firstMatch(html, /<main\b[^>]*>([\s\S]*?)<\/main>/i) || firstMatch(html, /<article\b[^>]*>([\s\S]*?)<\/article>/i)
    || firstMatch(html, /<body\b[^>]*>([\s\S]*?)<\/body>/i) || html;
  const main = strip(body, ['script', 'style', 'noscript', 'svg', 'nav', 'header', 'footer', 'aside', 'form'])
    .replace(/<\/(dt|dd|th|td|label)>/gi, '</$1>\n'); // "Location" / "Pune" pairs on their own lines
  return htmlToText(main, max);
}

/**
 * A job page without job data -> a role from page rules, or null if it doesn't look like one job.
 * Title: the main heading. Description: the page's own main text. Location: a "Location:" line.
 */
export function pageRole(html, pageUrl) {
  const heading = clean(htmlToText(firstMatch(html, /<h1\b[^>]*>([\s\S]*?)<\/h1>/i), 300));
  const og = firstMatch(html, /<meta\b[^>]*property\s*=\s*["']og:title["'][^>]*content\s*=\s*["']([^"']*)["']/i)
    || firstMatch(html, /<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = heading || clean(htmlToText(og, 300)).split(/\s+[|–—-]\s+/)[0];
  if (!title || title.length < 3 || title.length > 120 || GENERIC_TITLE.test(title)) return null;

  const description = mainText(html);
  if (description.length < 300 || JOB_SIGNS.filter(re => re.test(description)).length < 3) return null;
  // A job page has an Apply button or link; an article about working there doesn't.
  const applyLink = linksIn(html, pageUrl).find(l => APPLY.test(l.text) || /\/apply(\/|$|\?)/i.test(new URL(l.url).pathname));
  const applyButton = /<button\b[^>]*>\s*(?:<[^>]+>\s*)*apply\b[^<]{0,30}</i.test(html);
  if (!applyLink && !applyButton) return null;

  // "Location: Pune" or a "Location" label with the value on the next line, plus a "Country" one.
  const label = name => clean(firstMatch(description, new RegExp(`(?:^|\\n)[ \\t]*(?:job |work )?${name}[ \\t]*(?::[ \\t]*|[–-][ \\t]+|\\n+)([^\\n]{2,120})`, 'i')));
  const city = label('locations?');
  const country = label('country');
  const location = [city, country && !city.toLowerCase().includes(country.toLowerCase()) ? country : '']
    .filter(Boolean).join(', ').slice(0, 200);
  const apply = applyLink?.url || pageUrl;
  return {
    title,
    company: '',
    location,
    // Without a labelled location, places are matched against the top of the page (where sites show it).
    places: clean(`${location} · ${description.slice(0, 300)}`).toLowerCase(),
    remote: /\bremote\b/i.test(`${title} ${location}`),
    type: '',
    url: pageUrl,
    apply_url: apply,
    posted: '',
    description,
    method: 'page',
  };
}

// A careers landing page's link to its list of openings.
const ALL_JOBS = /^((see|view|explore|browse|search|find)( all)?( (open|current|our|the))? (jobs|roles|positions|openings|vacancies|opportunities)|(all|open|current) (jobs|roles|positions|openings|vacancies)|job openings)\b/i;

const thin = html => htmlToText(strip(html, ['script', 'style', 'noscript']), 2000).length < 500;

/** Sitemap XML -> { indexes: nested sitemap addresses, urls: page addresses }. */
export function parseSitemap(xml) {
  const locs = block => [...block.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/gi)].map(m => unescapeAttr(m[1]));
  const indexes = [...String(xml).matchAll(/<sitemap\b[\s\S]*?<\/sitemap>/gi)].flatMap(m => locs(m[0]));
  const urls = [...String(xml).matchAll(/<url\b[\s\S]*?<\/url>/gi)].flatMap(m => locs(m[0]));
  return { indexes, urls };
}

async function sitemapLinks(fetcher, careers, site, limits) {
  const robots = await fetcher.robots(careers.origin);
  const listed = robots.sitemaps.map(u => normUrl(u, careers.href)).filter(u => u && sameSite(u, site));
  const queue = listed.length ? listed : [`${careers.origin}/sitemap.xml`];
  const done = new Set();
  const urls = [];
  while (queue.length && done.size < limits.sitemaps) {
    const next = queue.shift();
    if (done.has(next) || /\.gz$/i.test(next)) continue;
    done.add(next);
    const r = await fetcher.get(next, { kind: 'xml' });
    if (!r.ok) continue;
    const { indexes, urls: pages } = parseSitemap(r.body);
    const nested = indexes.map(u => normUrl(u, next)).filter(u => u && sameSite(u, site));
    const jobish = nested.filter(u => /job|career|position|vacanc|opening|requisition/i.test(u));
    queue.push(...(jobish.length ? jobish : nested));
    urls.push(...pages);
  }
  return urls;
}

// ---------- One company ----------

/**
 * Reads one careers site. source: { slug, url, known: { key: url or '' } }.
 * -> { roles, keys, complete, notJobs, stats }. Throws FeedError when the careers page can't be read.
 */
export async function fetchSite(source, { fetcher, renderer = null, ai = null, now = new Date(), limits = LIMITS }) {
  const started = Date.now();
  const outOfTime = () => Date.now() - started > limits.budgetMs;
  const careers = checkPageUrl(source.url);
  const listing = normUrl(careers.href);
  const known = new Map(Object.entries(source.known || {}));
  const found = new Map(); // job page address -> JobPosting from the careers page, if it had one
  const stats = { found: 0, read: 0, jsonld: 0, page: 0, ai: 0, aiInline: 0, rendered: 0, waiting: 0, gone: 0, sitemap: false, aiListing: false };

  const first = await fetcher.get(listing);
  if (first.robots) throw new FeedError(403, 'The site asks tools not to read its careers page (robots.txt).', 'robots');
  if (first.blocked) throw new FeedError(502, 'This site blocks automated visits.', 'blocked');
  if (first.login) throw new FeedError(401, 'The careers page needs a login.', 'login');
  if (!first.ok) throw new FeedError(502, first.status ? `Couldn't open the careers page (it answered ${first.status}).` : "Couldn't open the careers page.", 'failed');

  // The careers page may have moved to another domain (careers.acme.com -> careers.acme.in).
  const site = [...new Set([siteOf(careers.hostname), siteOf(new URL(first.url).hostname)])];
  const listings = new Set([listing, normUrl(first.url)]);
  const isJob = url => !listings.has(url) && isJobLink(url, listing, site);
  const add = (url, posting = null) => {
    if (found.size < limits.links && (!found.has(url) || posting)) found.set(url, posting);
  };
  const pages = []; // the HTML of every list page read, to look for a job board at the end
  const collect = (html, base) => {
    pages.push(html);
    for (const l of linksIn(html, base)) if (isJob(l.url)) add(l.url);
    for (const p of jobPostings(html)) {
      const url = normUrl(p.url, base);
      if (url && sameSite(url, site) && !listings.has(url)) add(url, p);
    }
  };

  // One list page: its links, its next pages, then the same page in the headless browser, because
  // many careers pages fill in their jobs with scripts.
  let complete = true;
  let renders = 0;
  let listPage = { html: first.body, url: first.url }; // the fullest list page, for the AI
  const readList = async page => {
    collect(page.body, page.url);
    listPage = { html: page.body, url: page.url };
    let next = nextPage(page.body, page.url, site);
    while (next && !listings.has(next)) {
      if (listings.size > limits.listPages) {
        complete = false;
        break;
      }
      listings.add(next);
      const r = await fetcher.get(next);
      if (!r.ok) {
        complete = false;
        break;
      }
      collect(r.body, r.url);
      next = nextPage(r.body, r.url, site);
    }
    if (renderer && renders < limits.renders) {
      renders += 1;
      const r = await renderer.html(page.url);
      if (r) {
        stats.rendered += 1;
        collect(r.html, r.url);
        listPage = { html: r.html, url: r.url };
      }
    }
  };
  await readList(first);

  // A careers landing page: follow its "Explore all jobs" link once.
  if (!found.size) {
    const all = pages.flatMap(html => linksIn(html, first.url)).find(l => ALL_JOBS.test(l.text) && sameSite(l.url, site) && !listings.has(l.url));
    if (all) {
      listings.add(all.url);
      const page = await fetcher.get(all.url);
      if (page.ok) await readList(page);
    }
  }

  // Still nothing the link rules recognise: the AI says which links open one job, and which
  // openings are listed on the page itself (checked against the page, see aiPages.js).
  const inlineRoles = [];
  let aiListingFailed = false;
  if (!found.size && ai?.configured) {
    const seenLinks = new Set();
    const links = linksIn(listPage.html, listPage.url)
      .filter(l => sameSite(l.url, site) && !listings.has(l.url) && !seenLinks.has(l.url) && seenLinks.add(l.url));
    const answer = ai.available ? await aiListing(ai, { text: mainText(listPage.html, 20000), links, pageUrl: listPage.url }) : null;
    if (!answer) {
      aiListingFailed = true;
      complete = false;
    } else {
      stats.aiListing = true;
      for (const url of answer.jobs) if (!listings.has(url)) add(url);
      const listUrl = normUrl(listPage.url);
      listings.add(listUrl); // so the recheck below knows inline roles by their address
      for (const j of answer.inline) inlineRoles.push({ ...j, url: listUrl, key: keyOf(source.slug, `${listUrl}\n${norm(j.title)}`) });
    }
  }

  // No job links on the pages at all: the site's sitemaps (they can hold old pages too, so they
  // are only used when the careers page itself shows nothing).
  if (!found.size && !inlineRoles.length) {
    for (const url of await sitemapLinks(fetcher, careers, site, limits)) {
      const tidy = normUrl(url, careers.href);
      if (isJob(tidy)) add(tidy);
    }
    stats.sitemap = found.size > 0;
  }

  if (!found.size && !inlineRoles.length) {
    const board = pages.flatMap(findBoards)[0];
    if (board) throw new FeedError(422, `This page lists its jobs on ${BOARDS[board.ats]} (${board.slug}). Follow that board instead.`, 'board');
    if (aiListingFailed) throw new FeedError(503, 'No job links found, and AI reading was not available this run. It will try again at the next check.', 'none');
    throw new FeedError(404, 'No job pages found on this careers page. If it has openings, add them by hand.', 'none');
  }
  stats.found = found.size + inlineRoles.length;

  // Read one job page -> { role } | { notJob } | { blocked } | {} (couldn't tell; try next run)
  const read = async (url, inline) => {
    const page = await fetcher.get(url);
    if (page.robots || [404, 410].includes(page.status)) return { notJob: true };
    if (page.blocked) return { blocked: true };
    if (!page.ok) return {};
    let html = page.body;
    let postings = jobPostings(html);
    if (!postings.length && !pageRole(html, url) && renderer && renders < limits.renders && thin(html)) {
      renders += 1;
      const r = await renderer.html(url);
      if (r) {
        stats.rendered += 1;
        html = r.html;
        postings = jobPostings(html);
      }
    }
    const posting = postings.find(p => normUrl(p.url, url) === url) || postings[0] || inline;
    if (posting) {
      const role = postingRole(posting, url, now);
      if (role?.expired) return { notJob: true };
      if (role) return { role };
    }
    const rule = pageRole(html, url);
    // Page rules that found a job and its location are enough; otherwise the AI reads the page.
    if (rule?.location || !ai?.configured) return rule ? { role: rule } : { notJob: true };
    const text = mainText(html);
    const got = ai.available ? await aiJobPage(ai, { text, links: linksIn(html, url), pageUrl: url }) : null;
    if (!got) return rule ? { role: rule } : {}; // no AI this run: try this page again next run
    if (got.notJob) return rule ? { role: rule } : { notJob: true };
    return {
      role: {
        title: got.title,
        company: '',
        location: got.location,
        places: clean(`${got.location} · ${text.slice(0, 300)}`).toLowerCase(),
        remote: got.remote,
        type: got.type,
        url,
        apply_url: got.apply_url,
        posted: '',
        description: text, // the page's own words, never the AI's
        method: 'ai',
      },
    };
  };

  const roles = [];
  const notJobs = [];
  const keys = new Set();
  let blocked = 0;
  for (const [url, inline] of found) {
    const key = keyOf(source.slug, url);
    keys.add(key);
    if (known.has(key)) continue;
    if (stats.read >= limits.pages || outOfTime() || blocked >= 3) {
      stats.waiting += 1;
      continue;
    }
    stats.read += 1;
    const result = await read(url, inline);
    if (result.blocked) blocked += 1;
    if (result.notJob) notJobs.push(key);
    if (result.role) {
      roles.push({ ...result.role, key });
      stats[result.role.method] += 1;
    }
  }

  // Openings listed on the careers page itself (no page of their own), as the AI read them.
  for (const r of inlineRoles) {
    keys.add(r.key);
    if (known.has(r.key)) continue;
    stats.aiInline += 1;
    roles.push({
      key: r.key, title: r.title, company: '', location: r.location, places: [r.location, r.title].filter(Boolean).join(' · ').toLowerCase(),
      remote: /\bremote\b/i.test(`${r.title} ${r.location}`), type: '', url: r.url, apply_url: r.apply_url, posted: '',
      description: '', method: 'ai',
    });
  }

  // Saved roles no longer linked: gone only if their page is gone or no longer a job.
  let rechecked = 0;
  for (const [key, url] of known) {
    if (!url || keys.has(key)) continue;
    if (listings.has(url)) {
      // An opening listed on the careers page itself: gone only if the AI read the page and it wasn't there.
      if (stats.aiListing) stats.gone += 1;
      else keys.add(key);
      continue;
    }
    if (rechecked >= limits.recheck || outOfTime()) {
      keys.add(key); // not checked this time: still counts as listed
      continue;
    }
    rechecked += 1;
    const page = await fetcher.get(url);
    const gone = [404, 410].includes(page.status) || page.robots
      || (page.ok && !jobPostings(page.body).some(p => !postingRole(p, url, now)?.expired) && !pageRole(page.body, url));
    if (gone) stats.gone += 1;
    else keys.add(key);
  }

  return { roles, keys: [...keys], complete, notJobs, stats };
}
