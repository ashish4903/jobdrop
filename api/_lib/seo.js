// Server-side helpers for link previews (WhatsApp, LinkedIn…), Google for Jobs
// structured data and the sitemap. Pure functions, no network here.

export const SITE_NAME = 'JobDrop';
const DEFAULT_DESCRIPTION = 'Free job openings in one place. Search, filter and apply, and share any opening with one tap. No ads, no sign-up, no tracking.';
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TYPES = { 'full-time': 'Full-time', 'part-time': 'Part-time', internship: 'Internship', contract: 'Contract' };
const MODES = { onsite: 'On-site', hybrid: 'Hybrid', remote: 'Remote' };
const EXPERIENCE = { fresher: 'Fresher', '1-3': '1–3 years', '3-5': '3–5 years', '5+': '5+ years' };
const EMPLOYMENT = { 'full-time': 'FULL_TIME', 'part-time': 'PART_TIME', internship: 'INTERN', contract: 'CONTRACTOR' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const escapeHtml = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const clip = (s, n) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length <= n ? t : `${t.slice(0, n - 1).replace(/\s+\S*$/, '')}…`;
};

const niceDate = ymd => {
  const [y, m, d] = String(ymd).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};

/** Today as YYYY-MM-DD (UTC, like the database's current_date on Supabase). */
export const todayUtc = (now = new Date()) => now.toISOString().slice(0, 10);

export const isOpen = (job, on = todayUtc()) => job?.status === 'published' && String(job.expires_on) >= on;

/** Title and description for a job's link preview. */
export function jobMeta(job) {
  const where = [job.location, job.work_mode !== 'onsite' && MODES[job.work_mode]].filter(Boolean).join(' · ');
  const facts = [where && `📍 ${where}`, `💼 ${TYPES[job.job_type] || ''} · ${EXPERIENCE[job.experience] || ''}`];
  if (job.last_date) facts.push(`⏳ Apply by ${niceDate(job.last_date)}`);
  return {
    title: `${job.title} at ${job.company}`,
    description: clip(`${facts.join(' | ')}. ${job.description || ''}`, 200),
  };
}

const country = c => (/^[A-Z]{2}$/.test(c || '') ? c : 'IN');

/** schema.org JobPosting for Google for Jobs. */
export function jobPosting(job, url, { countryCode } = {}) {
  const cc = country(countryCode);
  const paragraphs = String(job.description || `${job.title} at ${job.company}.`)
    .split(/\n{2,}/).map(p => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('');
  const data = {
    '@context': 'https://schema.org/',
    '@type': 'JobPosting',
    title: job.title,
    description: paragraphs,
    datePosted: String(job.created_at).slice(0, 10),
    validThrough: `${job.expires_on}T23:59:59`,
    employmentType: EMPLOYMENT[job.job_type] || 'OTHER',
    hiringOrganization: { '@type': 'Organization', name: job.company },
    directApply: false,
    url,
  };
  if (job.skills?.length) data.skills = job.skills.join(', ');
  if (job.experience === 'fresher') {
    data.experienceRequirements = 'no requirements';
  } else {
    const months = { '1-3': 12, '3-5': 36, '5+': 60 }[job.experience];
    if (months) data.experienceRequirements = { '@type': 'OccupationalExperienceRequirements', monthsOfExperience: months };
  }
  const places = String(job.location || '').split(/[,/|]| or /).map(s => s.trim()).filter(Boolean).slice(0, 5);
  if (job.work_mode === 'remote') {
    data.jobLocationType = 'TELECOMMUTE';
    data.applicantLocationRequirements = { '@type': 'Country', name: cc };
  }
  if (places.length && job.work_mode !== 'remote') {
    data.jobLocation = places.map(p => ({
      '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: p, addressCountry: cc },
    }));
  } else if (!places.length && job.work_mode !== 'remote') {
    data.jobLocation = { '@type': 'Place', address: { '@type': 'PostalAddress', addressCountry: cc } };
  }
  return data;
}

// "</script>" inside JSON must not end the script element.
const jsonForHtml = data => JSON.stringify(data).replace(/</g, '\\u003c');

/**
 * The app's index.html with page-specific head tags: title, description, Open Graph
 * (WhatsApp/LinkedIn/Facebook previews), Twitter, canonical, robots and JSON-LD.
 */
export function renderHead(html, { title, description, url, image, noindex = false, jsonLd = null }) {
  const tags = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}">`,
    `<link rel="canonical" href="${escapeHtml(url)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
    `<meta property="og:url" content="${escapeHtml(url)}">`,
    `<meta property="og:image" content="${escapeHtml(image)}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="JobDrop: fresh job openings">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    noindex && `<meta name="robots" content="noindex">`,
    jsonLd && `<script type="application/ld+json">${jsonForHtml(jsonLd)}</script>`,
  ].filter(Boolean).join('\n  ');
  const cleaned = html
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta\s+(?:name="description"|property="og:[^"]+"|name="twitter:[^"]+")[^>]*>\s*/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*>\s*/gi, '');
  return cleaned.replace(/<\/head>/i, `  ${tags}\n</head>`);
}

export function homeHead(siteUrl) {
  return {
    title: `${SITE_NAME} · Fresh job openings`,
    description: DEFAULT_DESCRIPTION,
    url: `${siteUrl}/`,
    image: `${siteUrl}/og-image.png`,
  };
}

/** sitemap.xml for the home page, About and every open job. */
export function sitemap(siteUrl, jobs) {
  const entry = (loc, lastmod) => `  <url><loc>${escapeHtml(loc)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    entry(`${siteUrl}/`),
    entry(`${siteUrl}/about`),
    entry(`${siteUrl}/stories`),
    entry(`${siteUrl}/share`),
    entry(`${siteUrl}/feedback`),
    ...jobs.map(j => entry(`${siteUrl}/job/${j.id}`, String(j.updated_at || j.created_at).slice(0, 10))),
    '</urlset>',
    '',
  ].join('\n');
}

export function robots(siteUrl) {
  return `User-agent: *\nAllow: /\nDisallow: /admin\n\nSitemap: ${siteUrl}/sitemap.xml\n`;
}

/** The public site address: SITE_URL if set, otherwise the address the request came to. */
export function siteUrlFrom(request, env = {}) {
  if (/^https:\/\/[^/\s]+$/.test(env.SITE_URL || '')) return env.SITE_URL;
  const u = new URL(request.url);
  const host = request.headers.get('x-forwarded-host') || u.host;
  const proto = (request.headers.get('x-forwarded-proto') || u.protocol.replace(':', '')).split(',')[0];
  return `${proto}://${host}`;
}
