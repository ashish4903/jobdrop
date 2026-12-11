// Small visual helpers: company letter badges, "new" labels and category emoji.

export const CATEGORY_EMOJI = {
  software: '💻', data: '📊', design: '🎨', marketing: '📣', sales: '🤝', finance: '💰', hr: '🧑‍💼',
  operations: '⚙️', support: '🎧', engineering: '🛠️', healthcare: '🩺', education: '📚', other: '✨',
};

/** "Example Tech" -> "ET", "Acme" -> "A", "(Stealth)" -> "S". */
export function monogram(name) {
  const words = String(name || '').match(/[\p{L}\p{N}]+/gu) || [];
  if (!words.length) return '?';
  const letters = words.length > 1 ? words[0][0] + words[1][0] : words[0][0];
  return letters.toUpperCase();
}

/** A stable colour (hue 0–359) for a company, so its badge looks the same everywhere. */
export function hueFor(name) {
  let h = 0;
  for (const ch of String(name || '').toLowerCase()) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h % 360;
}

const HOUR = 3600000;

/** Posted in the last 48 hours. */
export const isNew = (job, now = Date.now()) => now - new Date(job.created_at).getTime() < 48 * HOUR;

/** Posted since midnight today (visitor's time). */
export function postedToday(job, now = new Date()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  return new Date(job.created_at) >= start;
}
