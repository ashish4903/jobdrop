import Icon from './Icon.jsx';
import { CATEGORIES, EXPERIENCE, JOB_TYPES, WORK_MODES } from '../lib/jobs.js';

function Select({ id, label, value, options, onChange }) {
  return (
    <label className="select" htmlFor={id}>
      <span className="sr-only">{label}</span>
      <select id={id} value={value || ''} onChange={e => onChange(e.target.value)} className={value ? 'set' : ''}>
        <option value="">{label}: any</option>
        {Object.entries(options).map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );
}

export default function Filters({ filters, locations, onChange }) {
  const set = key => value => onChange({ ...filters, [key]: value || undefined });
  const active = Object.values(filters).some(Boolean);
  const locs = Object.fromEntries(locations.map(l => [l, l]));
  if (filters.loc && !locs[filters.loc]) locs[filters.loc] = filters.loc;

  return (
    <form className="filters" role="search" onSubmit={e => e.preventDefault()}>
      <label className="search" htmlFor="q">
        <Icon name="search" />
        <span className="sr-only">Search jobs</span>
        <input id="q" type="search" value={filters.q || ''} onChange={e => set('q')(e.target.value)}
          placeholder="Search role, company or skill" autoComplete="off" enterKeyHint="search" maxLength={80} />
      </label>
      <div className="selects">
        <Select id="f-type" label="Type" value={filters.type} options={JOB_TYPES} onChange={set('type')} />
        <Select id="f-exp" label="Experience" value={filters.exp} options={EXPERIENCE} onChange={set('exp')} />
        <Select id="f-loc" label="Location" value={filters.loc} options={locs} onChange={set('loc')} />
        <Select id="f-mode" label="Work mode" value={filters.mode} options={WORK_MODES} onChange={set('mode')} />
        <Select id="f-cat" label="Field" value={filters.cat} options={CATEGORIES} onChange={set('cat')} />
      </div>
      {active && <button type="button" className="link-button" onClick={() => onChange({})}>Clear filters</button>}
    </form>
  );
}
