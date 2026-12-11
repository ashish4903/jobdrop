// Job data helpers: labels, expiry, filtering, sharing. No network here.

export const JOB_TYPES = { 'full-time': 'Full-time', 'part-time': 'Part-time', internship: 'Internship', contract: 'Contract' };
export const WORK_MODES = { onsite: 'On-site', hybrid: 'Hybrid', remote: 'Remote' };
export const EXPERIENCE = { fresher: 'Fresher', '1-3': '1–3 years', '3-5': '3–5 years', '5+': '5+ years' };
export const CATEGORIES = {
  software: 'Software', data: 'Data', design: 'Design', marketing: 'Marketing', sales: 'Sales',
  finance: 'Finance', hr: 'HR', operations: 'Operations', support: 'Customer support',
  engineering: 'Engineering', healthcare: 'Healthcare', education: 'Education', other: 'Other',
};

const DAY = 86400000;

/** Today as YYYY-MM-DD in the visitor's own time zone. */
export function today(now = new Date()) {
  const d = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 10);
}

const dayNumber = ymd => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)) / DAY;

/** Days left to apply: 0 on the last day, negative once it has passed. */
export function daysLeft(job, on = today()) {
  if (!job?.expires_on) return null;
  return dayNumber(job.expires_on) - dayNumber(on);
}

export function isOpen(job, on = today()) {
  return job?.status === 'published' && (daysLeft(job, on) ?? -1) >= 0;
}

/** "Today", "Yesterday", "3 days ago", or a date for older posts. */
export function postedLabel(createdAt, now = new Date()) {
  const days = dayNumber(today(now)) - dayNumber(today(new Date(createdAt)));
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return new Date(createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function deadlineLabel(job, on = today()) {
  const left = daysLeft(job, on);
  if (left == null) return '';
  if (left < 0) return 'Expired';
  if (left === 0) return 'Last day today';
  if (left === 1) return '1 day left';
  return `${left} days left`;
}

// ----- Filters (kept in the URL so a filtered list can be shared) -----

export const FILTER_KEYS = ['q', 'type', 'mode', 'exp', 'cat', 'loc', 'soon', 'sort'];

/** "Closing soon" means 7 days or fewer left to apply. */
export const SOON_DAYS = 7;

export function filtersFromQuery(query) {
  const f = {};
  for (const k of FILTER_KEYS) {
    const v = (query.get(k) || '').trim().slice(0, 80);
    if (v) f[k] = v;
  }
  return f;
}

export function filtersToSearch(filters) {
  const p = new URLSearchParams();
  for (const k of FILTER_KEYS) if (filters[k]) p.set(k, filters[k]);
  const s = p.toString();
  return s ? `?${s}` : '';
}

const norm = s => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

/** Each search word must appear in the title, company, location, skills or category. */
export function matches(job, filters) {
  if (filters.type && job.job_type !== filters.type) return false;
  if (filters.mode && job.work_mode !== filters.mode) return false;
  if (filters.exp && job.experience !== filters.exp) return false;
  if (filters.cat && job.category !== filters.cat) return false;
  if (filters.loc && !norm(job.location).includes(norm(filters.loc))) return false;
  if (filters.soon && !((daysLeft(job, filters.on) ?? 99) <= SOON_DAYS)) return false;
  if (filters.q) {
    const hay = norm([job.title, job.company, job.location, CATEGORIES[job.category], ...(job.skills || [])].join(' '));
    return norm(filters.q).split(/\s+/).filter(Boolean).every(w => hay.includes(w));
  }
  return true;
}

export const filterJobs = (jobs, filters) => jobs.filter(j => matches(j, filters));

/** Newest first (default), or the ones closing soonest first. */
export function sortJobs(jobs, sort) {
  const list = [...jobs];
  if (sort === 'closing') {
    list.sort((a, b) => String(a.expires_on).localeCompare(String(b.expires_on)) || String(b.created_at).localeCompare(String(a.created_at)));
  } else {
    list.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  }
  return list;
}

const cities = job => String(job.location || '').split(/[,/|]| or /).map(c => norm(c.trim())).filter(Boolean);

/** Up to n other jobs most like this one: same field, same city, same level, shared skills. */
export function similarJobs(job, jobs, n = 3) {
  const mine = new Set(cities(job));
  const skills = new Set((job.skills || []).map(norm));
  return jobs
    .filter(j => j.id !== job.id)
    .map(j => {
      let score = 0;
      if (j.category === job.category && job.category !== 'other') score += 3;
      if (cities(j).some(c => mine.has(c))) score += 2;
      if (j.work_mode === 'remote' && job.work_mode === 'remote') score += 2;
      if (j.experience === job.experience) score += 1;
      score += Math.min(3, (j.skills || []).filter(s => skills.has(norm(s))).length);
      return { j, score };
    })
    .filter(x => x.score >= 2)
    .sort((a, b) => b.score - a.score || String(b.j.created_at).localeCompare(String(a.j.created_at)))
    .slice(0, n)
    .map(x => x.j);
}

/** Cities that appear in the list, most common first, for the location filter. */
export function locations(jobs) {
  const count = new Map();
  for (const j of jobs) {
    for (const part of String(j.location || '').split(/[,/|]| or /)) {
      const name = part.trim();
      if (!name || name.length > 40) continue;
      const key = norm(name);
      const seen = count.get(key) || { name, n: 0 };
      seen.n += 1;
      count.set(key, seen);
    }
  }
  return [...count.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).map(c => c.name);
}

// ----- Sharing -----

export function shareText(job, url) {
  const where = [job.location, WORK_MODES[job.work_mode] !== 'On-site' && WORK_MODES[job.work_mode]].filter(Boolean).join(' · ');
  return [
    `*${job.title}* at ${job.company}`,
    where && `📍 ${where}`,
    `💼 ${JOB_TYPES[job.job_type] || ''} · ${EXPERIENCE[job.experience] || ''}`,
    `Apply here: ${url}`,
  ].filter(Boolean).join('\n');
}

export const whatsappUrl = text => `https://wa.me/?text=${encodeURIComponent(text)}`;

/** Only https links are ever rendered (the database enforces this too). */
export function safeUrl(value) {
  try {
    const u = new URL(String(value || ''));
    return u.protocol === 'https:' ? u.href : '';
  } catch {
    return '';
  }
}

const EMAIL = /^[^@\s?&]+@[^@\s?&]+\.[a-z]{2,}$/i;

/** The main way to apply: company link, then email, then the original post. */
export function applyLink(job) {
  const url = safeUrl(job.apply_url);
  if (url) return { href: url, label: 'Apply on company site', external: true };
  if (EMAIL.test(job.apply_email || '')) {
    const subject = encodeURIComponent(`Application: ${job.title}`);
    return { href: `mailto:${job.apply_email}?subject=${subject}`, label: 'Apply by email', external: false };
  }
  const source = safeUrl(job.source_url);
  if (source) return { href: source, label: 'Apply via the original post', external: true };
  return null;
}
