// One-tap shortcuts for the most common searches. Each one just sets a normal filter.
const QUICK = [
  ['exp', 'fresher', '🎓', 'Fresher-friendly'],
  ['mode', 'remote', '🏡', 'Remote'],
  ['type', 'internship', '🎒', 'Internships'],
  ['soon', '1', '🔥', 'Closing soon'],
];

export default function QuickFilters({ filters, onChange }) {
  return (
    <div className="quick-row" role="group" aria-label="Quick filters">
      {QUICK.map(([key, value, emoji, label]) => {
        const on = filters[key] === value;
        return (
          <button key={key} type="button" className="quick-chip" aria-pressed={on}
            onClick={() => onChange({ ...filters, [key]: on ? undefined : value })}>
            <span className="chip-emoji" aria-hidden="true">{emoji}</span>{label}
          </button>
        );
      })}
    </div>
  );
}
