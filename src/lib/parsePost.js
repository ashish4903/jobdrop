// Pre-fills the job form from text pasted from a LinkedIn post (or any job post).
// Plain pattern matching, all in the browser: nothing is sent anywhere, and the
// admin always reviews every field before publishing.

const URL_RE = /https:\/\/[^\s<>"'()]+[^\s<>"'().,;:!?]/g;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// Indian and international phone numbers: +91 98765 43210, 98765-43210, (022) 1234 5678
const PHONE_RE = /(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{2,5}\)?[\s-]?)?\d{3,5}[\s-]?\d{4,5}/g;

const LABELS = {
  title: /^(?:job\s*title|role|position|designation|post|opening|title|profile)$/i,
  company: /^(?:company|organi[sz]ation|employer|client|company\s*name)$/i,
  location: /^(?:location|job\s*location|work\s*location|place|city|locations?)$/i,
  experience: /^(?:experience|exp|work\s*experience|experience\s*required|yoe)$/i,
  skills: /^(?:skills?|key\s*skills|skills\s*required|tech\s*stack|technologies|requirements?)$/i,
  lastDate: /^(?:last\s*date(?:\s*to\s*apply)?|apply\s*by|deadline|closing\s*date|apply\s*before)$/i,
  apply: /^(?:apply(?:\s*(?:here|link|at|now))?|link|application\s*link|registration\s*link)$/i,
  email: /^(?:e-?mail|mail|send\s*(?:your\s*)?(?:cv|resume)(?:\s*to)?|share\s*(?:your\s*)?(?:cv|resume)(?:\s*(?:at|to))?)$/i,
  type: /^(?:job\s*type|employment\s*type|type)$/i,
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const pad = n => String(n).padStart(2, '0');

function validDate(y, m, d) {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
    ? `${y}-${pad(m)}-${pad(d)}`
    : '';
}

/** "20 Dec 2026", "December 20, 2026", "20/12/2026" (day first), "2026-12-20" -> "2026-12-20". */
export function parseDate(text, now = new Date()) {
  const s = String(text).toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, '$1');
  let m = /(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return validDate(+m[1], +m[2], +m[3]);
  m = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(s);
  if (m) return validDate(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  const month = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
  m = new RegExp(`(\\d{1,2})\\s*${month},?\\s*(\\d{4})?`).exec(s);
  if (m) return validDate(m[3] ? +m[3] : now.getFullYear(), MONTHS.indexOf(m[2]) + 1, +m[1]);
  m = new RegExp(`${month}\\s*(\\d{1,2}),?\\s*(\\d{4})?`).exec(s);
  if (m) return validDate(m[3] ? +m[3] : now.getFullYear(), MONTHS.indexOf(m[1]) + 1, +m[2]);
  return '';
}

/** "0-1 years", "Freshers", "2+ yrs", "3 to 5 years" -> one of the experience levels. */
export function parseExperience(text) {
  const s = String(text).toLowerCase();
  if (/fresher|entry[\s-]?level|no experience|graduates? 20\d\d/.test(s)) return 'fresher';
  const m = /(\d+(?:\.\d+)?)\s*(?:\+|-|–|to)?\s*(\d+(?:\.\d+)?)?\s*\+?\s*(?:years?|yrs?)/.exec(s)
    || /(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)/.exec(s);
  if (!m) return '';
  const min = parseFloat(m[1]);
  if (min < 1) return 'fresher';
  if (min < 3) return '1-3';
  if (min < 5) return '3-5';
  return '5+';
}

export function parseJobType(text) {
  const s = String(text).toLowerCase();
  if (/\bintern(ship)?s?\b|\bstipend\b/.test(s)) return 'internship';
  if (/\bcontract(ual)?\b|\bfreelance\b/.test(s)) return 'contract';
  if (/\bpart[\s-]?time\b/.test(s)) return 'part-time';
  return 'full-time';
}

export function parseWorkMode(text) {
  const s = String(text).toLowerCase();
  if (/\bhybrid\b/.test(s)) return 'hybrid';
  if (/\bremote\b|\bwork from home\b|\bwfh\b/.test(s)) return 'remote';
  return 'onsite';
}

const CATEGORY_WORDS = [
  ['data', /\bdata\b|\banalyst\b|\bsql\b|\bpower ?bi\b|\btableau\b|\bmachine learning\b|\bml\b|\bai engineer\b/],
  ['design', /\bdesigner\b|\bui\b|\bux\b|\bfigma\b|\bgraphic\b/],
  ['software', /\bdeveloper\b|\bsoftware\b|\bsde\b|\bfrontend\b|\bfront-end\b|\bbackend\b|\bback-end\b|\bfull ?stack\b|\breact\b|\bjava\b|\bpython\b|\bdevops\b|\bqa\b|\btester\b|\b\.net\b|\bnode\b|\bsre\b|\bsite reliability\b|\bcloud\b|\bplatform engineer\b|\bkubernetes\b|\baws\b|\bazure\b|\bgcp\b|\bsdet\b|\bandroid\b|\bios\b|\bmobile developer\b|\bprogrammer\b|\bsecurity engineer\b|\bcyber ?security\b/],
  ['marketing', /\bmarketing\b|\bseo\b|\bcontent writer\b|\bsocial media\b|\bbrand\b/],
  ['sales', /\bsales\b|\bbusiness development\b|\bbde\b|\baccount executive\b/],
  ['finance', /\bfinance\b|\baccount(ant|ing|s)\b|\bca\b|\baudit\b|\btax\b|\bbanking\b/],
  ['hr', /\bhr\b|\bhuman resources\b|\brecruit(er|ment)\b|\btalent acquisition\b/],
  ['support', /\bcustomer (support|service|care)\b|\bbpo\b|\bcall cent(er|re)\b|\bhelp ?desk\b|\bvoice process\b/],
  ['healthcare', /\bnurse\b|\bdoctor\b|\bpharma\b|\bhospital\b|\bmedical\b|\bclinical\b/],
  ['education', /\bteacher\b|\btutor\b|\bfaculty\b|\blecturer\b|\btrainer\b/],
  ['engineering', /\bmechanical\b|\bcivil\b|\belectrical\b|\belectronics\b|\bproduction engineer\b|\bsite engineer\b/],
  ['operations', /\boperations\b|\blogistics\b|\bsupply chain\b|\bwarehouse\b|\badmin(istration)?\b/],
];

/** A best guess from the job title first, then the whole post. */
export function guessCategory(title, text = '') {
  for (const source of [title, text]) {
    const s = String(source).toLowerCase();
    for (const [cat, re] of CATEGORY_WORDS) if (re.test(s)) return cat;
  }
  return 'other';
}

const isLinkedIn = url => /^https:\/\/([a-z]+\.)?linkedin\.com\//i.test(url) || /^https:\/\/lnkd\.in\//i.test(url);
const APPLY_HINT = /apply|career|jobs?|forms\.gle|docs\.google\.com\/forms|lever\.co|greenhouse|workday|myworkdayjobs|naukri|recruit|hiring|smartrecruiters|zoho/i;

// "📍 Location: Pune" -> ["location", "Pune"]
function labelled(line) {
  const m = /^[^\p{L}\d]*([\p{L}][\p{L}\s/&.'-]{0,40}?)\s*[:：–—-]\s*(.+)$/u.exec(line.trim());
  if (!m) return null;
  for (const [field, re] of Object.entries(LABELS)) if (re.test(m[1].trim())) return [field, m[2].trim()];
  return null;
}

const splitSkills = s => [...new Set(String(s).split(/[,|/•;]|\band\b/).map(x => x.trim().replace(/\.$/, '')).filter(x => x && x.length <= 40))].slice(0, 20);

const firstMatch = (re, text) => (String(text).match(re) || [])[0] || '';

/**
 * Fields found in a pasted post. Only fields that were found are set;
 * `phones` lists phone numbers so the admin can decide whether to remove them.
 */
export function parsePost(raw, now = new Date()) {
  const text = String(raw || '').replace(/\r\n?/g, '\n').trim();
  const out = {};
  if (!text) return out;

  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  for (const line of lines) {
    const hit = labelled(line);
    if (!hit) continue;
    const [field, value] = hit;
    if (field === 'title' && !out.title) out.title = value.replace(/[.!]+$/, '').slice(0, 140);
    else if (field === 'company' && !out.company) out.company = value.replace(/[.!]+$/, '').slice(0, 120);
    else if (field === 'location' && !out.location) out.location = value.replace(/[.!]+$/, '').slice(0, 120);
    else if (field === 'experience' && !out.experience) out.experience = parseExperience(value) || undefined;
    else if (field === 'skills' && !out.skills) out.skills = splitSkills(value);
    else if (field === 'lastDate' && !out.last_date) out.last_date = parseDate(value, now) || undefined;
    else if (field === 'apply' && !out.apply_url) out.apply_url = firstMatch(URL_RE, value) || undefined;
    else if (field === 'email' && !out.apply_email) out.apply_email = firstMatch(EMAIL_RE, value) || undefined;
    else if (field === 'type') out.job_type = parseJobType(value);
  }

  // "Acme is hiring a Frontend Developer" / "We are hiring: Data Analyst" / "Hiring for Java Developer"
  if (!out.title || !out.company) {
    const m = /(?:^|\n)\s*(?:[^\p{L}\n]*)(?:([\p{L}][\p{L}\d&.' -]{1,60}?)\s+is\s+)?hiring\s*(?:for\s+|:\s*|an?\s+)?(?:an?\s+)?([\p{L}][^\n.!,(]{2,80})/iu.exec(text);
    if (m) {
      if (!out.company && m[1] && !/^we$/i.test(m[1].trim())) out.company = m[1].trim();
      if (!out.title && m[2]) out.title = m[2].replace(/\s+(?:at|in|for)\s+.*$/i, '').replace(/[#@].*$/, '').trim().slice(0, 140);
    }
  }

  const urls = [...new Set(text.match(URL_RE) || [])];
  const linkedIn = urls.find(isLinkedIn);
  if (linkedIn) out.source_url = linkedIn;
  if (!out.apply_url) {
    const others = urls.filter(u => !isLinkedIn(u));
    out.apply_url = others.find(u => APPLY_HINT.test(u)) || others[0];
  }
  if (!out.apply_email) out.apply_email = firstMatch(EMAIL_RE, text) || undefined;
  if (!out.experience) out.experience = parseExperience(text) || undefined;
  if (!out.job_type) out.job_type = parseJobType(`${out.title || ''}\n${text}`);
  out.work_mode = parseWorkMode(`${out.location || ''}\n${text}`);
  out.category = guessCategory(out.title || '', text);
  out.description = text.slice(0, 8000);

  const phones = (text.replace(URL_RE, ' ').match(PHONE_RE) || [])
    .map(p => p.trim())
    .filter(p => p.replace(/\D/g, '').length >= 10);
  if (phones.length) out.phones = [...new Set(phones)];

  for (const k of Object.keys(out)) if (out[k] === undefined || out[k] === '') delete out[k];
  return out;
}
