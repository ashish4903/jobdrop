// Company career feeds: the public job-board APIs of Greenhouse, Lever, Ashby and SmartRecruiters,
// and the public job data CareerPuck and Workday careers sites read (not documented for other apps).
// Only these fixed hosts are ever called (for Workday, <tenant>.wdN.myworkdayjobs.com), with a checked
// company slug, so /api/feeds can't be pointed at any other server. Every role becomes the same
// small shape (see role() below).

export const ATS = ['greenhouse', 'lever', 'ashby', 'smartrecruiters', 'careerpuck', 'workday'];
export const SLUG = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$/;
const PLACE = /^[a-z][a-z -]{0,29}$/;
const ID = /^[A-Za-z0-9_-]{1,80}$/;
export const DESCRIPTION_MAX = 8000;
const SR_PAGE = 100;
const SR_PAGES = 10;

const enc = encodeURIComponent;
const URLS = {
  greenhouse: slug => `https://boards-api.greenhouse.io/v1/boards/${enc(slug)}/jobs?content=true`,
  lever: slug => `https://api.lever.co/v0/postings/${enc(slug)}?mode=json`,
  ashby: slug => `https://api.ashbyhq.com/posting-api/job-board/${enc(slug)}`,
  smartrecruiters: (slug, offset = 0) => `https://api.smartrecruiters.com/v1/companies/${enc(slug)}/postings?limit=${SR_PAGE}&offset=${offset}`,
  careerpuck: slug => `https://api.careerpuck.com/v1/public/job-boards/${enc(slug)}`,
};

/** "india, Pune,remote" -> ['india', 'pune', 'remote'] (sorted, at most 10), or null if any is unusable. */
export function cleanPlaces(raw) {
  const list = String(raw || '').split(',').map(s => s.trim().toLowerCase().replace(/\s+/g, ' ')).filter(Boolean);
  if (list.length > 10 || list.some(p => !PLACE.test(p))) return null;
  return [...new Set(list)].sort();
}

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“',
  hellip: '…', bull: '•', centerdot: '·', middot: '·',
  // HTML5 names for punctuation (CareerPuck escapes nearly every symbol this way)
  semi: ';', sol: '/', bsol: String.fromCharCode(92), colon: ':', comma: ',', period: '.', excl: '!', quest: '?', num: '#',
  equals: '=', plus: '+', percnt: '%', dollar: '$', lowbar: '_', verbar: '|', ast: '*', hyphen: '-',
  lpar: '(', rpar: ')', lbrack: '[', rbrack: ']', lbrace: '{', rbrace: '}',
};
const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') {
    const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
  }
  return ENTITIES[e.toLowerCase()] ?? m;
});

/** Plain text from a job board: tidy spacing and cap the length. */
export function plain(value, max = DESCRIPTION_MAX) {
  const s = String(value || '')
    .replace(/\r/g, '')
    .replace(/[^\S\n]+/g, ' ') // spaces, tabs and non-breaking spaces, not new lines
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

/** Job-board HTML (sometimes HTML-escaped, as Greenhouse sends it) -> readable plain text. */
export function htmlToText(html, max = DESCRIPTION_MAX) {
  let s = String(html || '');
  if (/&lt;\/?[a-z]/i.test(s)) s = decode(s); // escaped HTML: unescape once to get the tags
  s = s
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|ul|ol|tr|section)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return plain(decode(s), max);
}

const https = value => {
  try {
    const u = new URL(String(value || ''));
    return u.protocol === 'https:' ? u.href : '';
  } catch {
    return '';
  }
};
const day = value => {
  if (value === undefined || value === null || value === '') return '';
  const d = new Date(typeof value === 'number' ? value : String(value));
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
};
const text = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const list = v => (Array.isArray(v) ? v : []);

function role(ats, slug, r) {
  const id = String(r.id ?? '');
  if (!ID.test(id) || !text(r.title) || !r.url) return null;
  return {
    key: `${ats}:${slug}:${id}`,
    title: text(r.title).slice(0, 120),
    company: text(r.company).slice(0, 80),
    location: text(r.location).slice(0, 200),
    places: text([r.location, ...(r.extra || [])].filter(Boolean).join(' · ')).toLowerCase().slice(0, 600),
    remote: Boolean(r.remote),
    type: text(r.type).slice(0, 60),
    url: r.url,
    apply_url: r.apply_url || r.url,
    posted: r.posted || '',
    description: r.description || '',
  };
}

const NORMALISE = {
  greenhouse: data => list(data?.jobs).map(j => ({
    id: j.id,
    title: j.title,
    company: j.company_name,
    location: j.location?.name,
    extra: list(j.offices).map(o => o?.name),
    remote: /remote/i.test(j.location?.name || ''),
    url: https(j.absolute_url),
    posted: day(j.first_published || j.updated_at),
    description: htmlToText(j.content),
  })),
  lever: data => list(data).map(j => ({
    id: j.id,
    title: j.text,
    location: j.categories?.location,
    extra: [...list(j.categories?.allLocations), j.country],
    remote: j.workplaceType === 'remote' || /remote/i.test(j.categories?.location || ''),
    type: j.categories?.commitment,
    url: https(j.hostedUrl),
    apply_url: https(j.applyUrl),
    posted: day(j.createdAt),
    description: plain([
      j.descriptionPlain || htmlToText(j.description),
      ...list(j.lists).map(l => `${text(l.text)}\n${htmlToText(l.content)}`),
      j.additionalPlain || htmlToText(j.additional),
    ].filter(Boolean).join('\n\n')),
  })),
  ashby: data => list(data?.jobs).filter(j => j.isListed !== false).map(j => ({
    id: j.id,
    title: j.title,
    location: j.location,
    extra: [
      ...list(j.secondaryLocations).map(l => l?.location),
      j.address?.postalAddress?.addressLocality,
      j.address?.postalAddress?.addressCountry,
    ],
    remote: Boolean(j.isRemote) || j.workplaceType === 'Remote',
    type: j.employmentType,
    url: https(j.jobUrl),
    apply_url: https(j.applyUrl),
    posted: day(j.publishedAt),
    description: j.descriptionPlain ? plain(j.descriptionPlain) : htmlToText(j.descriptionHtml),
  })),
  smartrecruiters: (data, slug) => list(data?.content).map(j => ({
    id: j.id,
    title: j.name,
    company: j.company?.name,
    location: j.location?.fullLocation || [j.location?.city, j.location?.country].filter(Boolean).join(', '),
    extra: [j.location?.country === 'in' ? 'India' : ''],
    remote: Boolean(j.location?.remote),
    type: j.typeOfEmployment?.label,
    url: `https://jobs.smartrecruiters.com/${enc(slug)}/${enc(j.id)}`,
    posted: day(j.releasedDate),
    description: '', // the list has none; the admin opens the posting
  })),
  careerpuck: data => list(data?.jobs).filter(j => !j.status || j.status === 'public').map(j => ({
    id: j.atsSourceId || j.permalink,
    title: j.title,
    company: data.employerProfile?.name,
    location: j.location,
    extra: list(j.offices).map(o => o?.name),
    remote: /remote/i.test(`${j.workplaceType || ''} ${j.location || ''}`),
    type: j.workType,
    url: https(j.publicUrl),
    apply_url: https(j.applyUrl),
    posted: day(j.postedAt),
    description: plain([j.salaryDescription && `Salary: ${text(j.salaryDescription)}`, htmlToText(j.content)].filter(Boolean).join('\n\n')),
  })),
};

/** Normalised roles from one API response. Rows without an id, title or https link are dropped. */
export function normalise(ats, slug, data) {
  return NORMALISE[ats](data, slug).map(r => role(ats, slug, r)).filter(Boolean);
}

/** True if the role is in one of the places (or remote, for the keyword "remote"). No places: every role. */
export function inPlaces(r, places) {
  if (!places?.length) return true;
  return places.some(p => (p === 'remote' && r.remote) || r.places.includes(p));
}

export class FeedError extends Error {
  constructor(status, message, code = '') {
    super(message);
    this.status = status;
    this.code = code; // 'blocked' when the site turned the request away with a bot check
  }
}

export const RETRY_MS = { value: 1500 };
const wait = ms => new Promise(done => setTimeout(done, ms));

async function getJson(url, fetchImpl, body) {
  const ask = () => fetchImpl(url, {
    method: body ? 'POST' : 'GET',
    headers: {
      Accept: 'application/json',
      'User-Agent': 'JobDrop job board',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(9000),
    redirect: 'error', // stay on the fixed host
  });
  // A bot check (Cloudflare and the like) means the site doesn't want automated visits: stop, don't retry.
  const blocked = r => Boolean(r.headers.get('cf-mitigated'));
  let res = await ask();
  if ((res.status === 429 || res.status === 503) && !blocked(res)) {
    // Busy: wait once (as long as it asks, up to 5 s) and try again.
    const asked = Number(res.headers.get('retry-after')) * 1000;
    await wait(Math.min(asked > 0 ? asked : RETRY_MS.value, 5000));
    res = await ask();
  }
  if (blocked(res)) throw new FeedError(502, 'The job board blocks automated visits.', 'blocked');
  if (res.status === 404) throw new FeedError(404, 'No job board found with that company name.');
  if (!res.ok) throw new FeedError(502, `The job board answered ${res.status}.`);
  try {
    return await res.json();
  } catch {
    throw new FeedError(502, "The job board's answer couldn't be read.");
  }
}

// ---------- Workday ----------
// Workday careers sites (acme.wd5.myworkdayjobs.com/External) read their jobs from a public JSON
// address on the same host, without a login. The slug carries the three parts: "acme.wd5.External".
// Workday turns away bursts (429), so requests go one at a time with a short pause, within a time budget.
const WD_SLUG = /^([a-z0-9][a-z0-9-]{0,40})\.(wd\d{1,3})\.([A-Za-z0-9_-]{1,60})$/i;
const WD_PAGE = 20; // Workday refuses bigger pages
const WD_PAGES = 25;
export const WD_PAUSE_MS = { value: 250 };

/** "acme.wd5.External" -> { tenant, wd, site }, or null. */
export function workdayParts(slug) {
  const m = WD_SLUG.exec(String(slug || ''));
  return m ? { tenant: m[1].toLowerCase(), wd: m[2].toLowerCase(), site: m[3] } : null;
}

const wdHost = p => `https://${p.tenant}.${p.wd}.myworkdayjobs.com`;
const wdApi = p => `${wdHost(p)}/wday/cxs/${enc(p.tenant)}/${enc(p.site)}`;

/** "Posted 3 Days Ago" / "Posted Today" / "Posted 30+ Days Ago" -> YYYY-MM-DD, or ''. */
export function workdayPosted(value, now = new Date()) {
  const t = String(value || '').toLowerCase();
  const m = /(\d+)\+?\s*days?/.exec(t);
  const days = /today/.test(t) ? 0 : /yesterday/.test(t) ? 1 : m ? Number(m[1]) : null;
  return days === null ? '' : day(now.getTime() - days * 86400000);
}

// The requisition id at the end of the job's path (".../Data-Analyst_JR1234"), so the key survives title edits.
const workdayId = (path, reqId) => {
  const tail = String(path || '').split('/').pop() || '';
  const req = /_([A-Za-z0-9-]{1,40})$/.exec(tail)?.[1] || String(reqId || '').replace(/[^A-Za-z0-9_-]/g, '-');
  return req || tail.slice(-80).replace(/[^A-Za-z0-9_-]/g, '-');
};

/** One Workday listing (and its details, when loaded) -> a role, in the shared shape. */
export function workdayRole(slug, item, info = null, now = new Date()) {
  const p = workdayParts(slug);
  if (!p || typeof item?.externalPath !== 'string' || !item.externalPath.startsWith('/')) return null;
  const location = info ? [info.location, ...list(info.additionalLocations)].filter(Boolean).join(' · ') : item.locationsText;
  const url = `${wdHost(p)}/${enc(p.site)}${item.externalPath.split('/').map(enc).join('/')}`;
  return role('workday', slug, {
    id: workdayId(item.externalPath, info?.jobReqId),
    title: info?.title || item.title,
    location,
    extra: [info?.country?.descriptor, info?.jobRequisitionLocation?.descriptor, info?.jobRequisitionLocation?.country?.descriptor],
    remote: /remote/i.test(`${location || ''} ${item.remoteType || ''}`),
    type: info?.timeType,
    url,
    apply_url: `${url}/apply`,
    posted: day(info?.startDate) || workdayPosted(item.postedOn, now),
    description: info ? htmlToText(info.jobDescription) : '',
  });
}

/**
 * details: how many roles in the places get their full description (each is one more request).
 * budgetMs: stop asking for more pages or details after this long; complete is then false only if
 * listing pages were missed.
 */
async function fetchWorkday(slug, { fetchImpl, places, now, details = 20, budgetMs = 25000 }) {
  const p = workdayParts(slug);
  if (!p) throw new FeedError(400, 'Unknown job board or company name.');
  const started = Date.now();
  const inTime = () => Date.now() - started < budgetMs;
  const pause = () => (WD_PAUSE_MS.value ? wait(WD_PAUSE_MS.value) : null);
  const page = offset => getJson(`${wdApi(p)}/jobs`, fetchImpl, { appliedFacets: {}, limit: WD_PAGE, offset, searchText: '' });

  const first = await page(0);
  const total = Number(first?.total) || 0;
  const items = [...list(first?.jobPostings)];
  const pages = Math.min(Math.ceil(total / WD_PAGE), WD_PAGES);
  let complete = total <= WD_PAGE * WD_PAGES;
  for (let n = 1; n < pages; n += 1) {
    if (!inTime()) { complete = false; break; }
    await pause();
    try {
      items.push(...list((await page(n * WD_PAGE))?.jobPostings));
    } catch {
      complete = false;
      break;
    }
  }

  const listed = items.map(item => ({ item, quick: workdayRole(slug, item, null, now) })).filter(r => r.quick);
  // Full details only for roles that may be in the places ("2 Locations" might be).
  const wanted = listed
    .filter(({ item, quick }) => /^\d+ locations?$/i.test(text(item.locationsText)) || inPlaces(quick, places))
    .slice(0, details);
  const info = new Map();
  for (const { item } of wanted) {
    if (!inTime()) break;
    await pause();
    try {
      const d = await getJson(`${wdApi(p)}${item.externalPath}`, fetchImpl);
      if (d?.jobPostingInfo) info.set(item.externalPath, d.jobPostingInfo);
    } catch (e) {
      // The role is still listed, without its description. A bot check: ask for no more.
      if (e?.code === 'blocked') break;
    }
  }

  const seen = new Set();
  const roles = listed
    .map(({ item, quick }) => (info.has(item.externalPath) && workdayRole(slug, item, info.get(item.externalPath), now)) || quick)
    .filter(r => !seen.has(r.key) && seen.add(r.key));
  return { roles, complete };
}

/** -> { roles, complete } for one company. complete is false if not every role could be fetched. */
export async function fetchFeed(ats, slug, { fetchImpl = fetch, places = [], now = new Date(), details, budgetMs } = {}) {
  if (!ATS.includes(ats) || !SLUG.test(slug)) throw new FeedError(400, 'Unknown job board or company name.');
  if (ats === 'workday') return fetchWorkday(slug, { fetchImpl, places, now, details, budgetMs });
  if (ats !== 'smartrecruiters') {
    return { roles: normalise(ats, slug, await getJson(URLS[ats](slug), fetchImpl)), complete: true };
  }
  // SmartRecruiters sends 100 roles at a time.
  const roles = [];
  let total = 0;
  let seen = 0;
  for (let page = 0; page < SR_PAGES; page += 1) {
    const data = await getJson(URLS.smartrecruiters(slug, page * SR_PAGE), fetchImpl);
    const rows = data?.content || [];
    total = Number(data?.totalFound) || 0;
    seen += rows.length;
    roles.push(...normalise(ats, slug, data));
    if (rows.length < SR_PAGE || seen >= total) break;
  }
  return { roles, complete: seen >= total };
}
