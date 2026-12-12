import { CATEGORIES } from '../lib/jobs.js';
import { CATEGORY_EMOJI } from '../lib/brand.js';

// Swipeable field chips with counts; only fields that have open jobs are shown.
export default function CategoryChips({ jobs, value, onChange }) {
  const counts = {};
  for (const j of jobs) counts[j.category] = (counts[j.category] || 0) + 1;
  const present = Object.keys(CATEGORIES).filter(c => counts[c] || c === value);
  if (present.length < 2 && !value) return null;

  return (
    <div className="chip-row" role="group" aria-label="Field">
      <button type="button" className="cat-chip" aria-pressed={!value} onClick={() => onChange(undefined)}>
        <span className="chip-emoji" aria-hidden="true">🌅</span>All <span className="n">{jobs.length}</span>
      </button>
      {present.map(c => (
        <button key={c} type="button" className="cat-chip" aria-pressed={value === c} onClick={() => onChange(value === c ? undefined : c)}>
          <span className="chip-emoji" aria-hidden="true">{CATEGORY_EMOJI[c]}</span>{CATEGORIES[c]} <span className="n">{counts[c] || 0}</span>
        </button>
      ))}
    </div>
  );
}
