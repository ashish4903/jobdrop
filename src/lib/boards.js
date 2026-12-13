// The job boards Company feeds can read, and how to recognise them in a link or in a careers page.
// No imports and no browser APIs: Admin and the /api/detect server function both use it.

export const BOARDS = {
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
  smartrecruiters: 'SmartRecruiters',
  careerpuck: 'CareerPuck',
};
export const BOARD_NAMES = 'Greenhouse, Lever, Ashby, SmartRecruiters or CareerPuck';
export const SLUG = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$/;

// Host -> board, and the path segments that come before the company's name
// (none on careers pages, /job-board/ on CareerPuck, and the API and embed paths).
const HOSTS = [
  [/^(job-)?boards(\.eu)?\.greenhouse\.io$/, 'greenhouse', []],
  [/^boards-api\.greenhouse\.io$/, 'greenhouse', ['v1', 'boards']],
  [/^jobs(\.eu)?\.lever\.co$/, 'lever', []],
  [/^api\.lever\.co$/, 'lever', ['v0', 'postings']],
  [/^jobs\.ashbyhq\.com$/, 'ashby', []],
  [/^api\.ashbyhq\.com$/, 'ashby', ['posting-api', 'job-board']],
  [/^(jobs|careers)\.smartrecruiters\.com$/, 'smartrecruiters', []],
  [/^api\.smartrecruiters\.com$/, 'smartrecruiters', ['v1', 'companies']],
  [/^app\.careerpuck\.com$/, 'careerpuck', ['job-board']],
  [/^api\.careerpuck\.com$/, 'careerpuck', ['v1', 'public', 'job-boards']],
];
// Path words that are never a company's name.
const NOT_A_SLUG = new Set(['embed', 'api', 'v0', 'v1', 'static', 'assets', 'js', 'css']);

/** A careers-page link (or "board/slug") -> { ats, slug }, or null if it isn't one of the supported boards. */
export function parseBoardLink(input) {
  const raw = String(input || '').trim();
  try {
    const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    const hit = HOSTS.find(([re]) => re.test(u.hostname.toLowerCase()));
    if (!hit) return null;
    const parts = u.pathname.split('/').filter(Boolean);
    if (hit[2].some(prefix => parts.shift() !== prefix)) return null;
    // Greenhouse's embed link: boards.greenhouse.io/embed/job_board?for=acme
    const slug = (hit[1] === 'greenhouse' && u.searchParams.get('for')) || parts[0] || '';
    return SLUG.test(slug) && !NOT_A_SLUG.has(slug.toLowerCase()) ? { ats: hit[1], slug } : null;
  } catch {
    return null;
  }
}

const CAREERS_PAGE = {
  greenhouse: slug => `https://job-boards.greenhouse.io/${slug}`,
  lever: slug => `https://jobs.lever.co/${slug}`,
  ashby: slug => `https://jobs.ashbyhq.com/${slug}`,
  smartrecruiters: slug => `https://jobs.smartrecruiters.com/${slug}`,
  careerpuck: slug => `https://app.careerpuck.com/job-board/${slug}`,
};

/** { ats, slug } -> the board's public careers-page link. */
export function boardUrl({ ats, slug }) {
  return CAREERS_PAGE[ats] ? CAREERS_PAGE[ats](slug) : '';
}

// Links to the supported boards inside a page, including JSON-escaped ones (https:\/\/…).
const BOARD_LINK = /(?:https?:)?\/\/((?:[a-z0-9-]+\.)*(?:greenhouse\.io|lever\.co|ashbyhq\.com|smartrecruiters\.com|careerpuck\.com))(\/[^\s"'<>\\)`]*)?/gi;

/** The boards a careers page links to or embeds -> [{ ats, slug }], most-mentioned first. */
export function findBoards(html) {
  const text = String(html || '').replace(/\\\//g, '/').replace(/&amp;/gi, '&').replace(/&#x2F;|&#47;/gi, '/');
  const found = new Map();
  for (const [, host, path = ''] of text.matchAll(BOARD_LINK)) {
    const board = parseBoardLink(`https://${host}${path}`);
    if (!board) continue;
    const key = `${board.ats}:${board.slug.toLowerCase()}`;
    const seen = found.get(key);
    if (seen) seen.count += 1;
    else found.set(key, { board, count: 1, order: found.size });
  }
  return [...found.values()]
    .sort((a, b) => b.count - a.count || a.order - b.order)
    .map(f => f.board);
}

// Hiring systems Company feeds can't read, so Admin can say which one a page uses.
const SYSTEMS = [
  [/myworkday(jobs|site)\.com/i, 'Workday'],
  [/\.icims\.com/i, 'iCIMS'],
  [/successfactors\.(com|eu)|\.sapsf\.(com|eu)/i, 'SuccessFactors'],
  [/taleo\.net/i, 'Taleo'],
  [/oraclecloud\.com\/hcmUI/i, 'Oracle Recruiting'],
  [/darwinbox\.(in|com)/i, 'Darwinbox'],
  [/\.keka\.com/i, 'Keka'],
  [/zohorecruit\.(com|in|eu)/i, 'Zoho Recruit'],
  [/freshteam\.com/i, 'Freshteam'],
  [/apply\.workable\.com/i, 'Workable'],
  [/\.recruitee\.com/i, 'Recruitee'],
  [/\.bamboohr\.com/i, 'BambooHR'],
  [/jobs\.jobvite\.com/i, 'Jobvite'],
  [/\.teamtailor\.com/i, 'Teamtailor'],
  [/\.jobs\.personio\.(de|com)/i, 'Personio'],
];

/** The name of an unsupported hiring system a page or link points to, or ''. */
export function findSystem(text) {
  const s = String(text || '');
  return SYSTEMS.find(([re]) => re.test(s))?.[1] || '';
}
