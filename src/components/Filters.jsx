import { useState } from 'react';
import Icon from './Icon.jsx';
import { EXPERIENCE, JOB_TYPES, WORK_MODES } from '../lib/jobs.js';

function Select({ id, label, value, options, onChange }) {
  return (
    <label className="select" htmlFor={id}>
      <span>{label}</span>
      <select id={id} value={value || ''} onChange={e => onChange(e.target.value)} className={value ? 'set' : ''}>
        <option value="">Any</option>
        {Object.entries(options).map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );
}

/** "Filters" panel (type, experience, location, work mode) and the sort order. */
export default function Filters({ filters, locations, onChange }) {
  const set = key => value => onChange({ ...filters, [key]: value || undefined });
  const active = ['type', 'exp', 'loc', 'mode'].filter(k => filters[k]).length;
  const [open, setOpen] = useState(active > 0);
  const locs = Object.fromEntries(locations.map(l => [l, l]));
  if (filters.loc && !locs[filters.loc]) locs[filters.loc] = filters.loc;
  const anyFilter = Object.entries(filters).some(([k, v]) => k !== 'sort' && v);

  return (
    <div className="filters">
      <div className="filter-bar">
        <button type="button" className="filter-toggle" aria-expanded={open} aria-controls="filter-panel" onClick={() => setOpen(o => !o)}>
          <Icon name="sliders" />Filters{active > 0 && <span className="dot-count">{active}</span>}
        </button>
        {anyFilter && (
          <button type="button" className="link-button" onClick={() => onChange({ sort: filters.sort })}>Clear all</button>
        )}
        <label className="sort">
          <span className="sr-only">Sort jobs</span>
          <select value={filters.sort || ''} onChange={e => set('sort')(e.target.value)}>
            <option value="">Newest first</option>
            <option value="closing">Closing soon first</option>
          </select>
        </label>
      </div>
      {open && (
        <div id="filter-panel" className="filter-panel">
          <Select id="f-type" label="Job type" value={filters.type} options={JOB_TYPES} onChange={set('type')} />
          <Select id="f-exp" label="Experience" value={filters.exp} options={EXPERIENCE} onChange={set('exp')} />
          <Select id="f-loc" label="Location" value={filters.loc} options={locs} onChange={set('loc')} />
          <Select id="f-mode" label="Work mode" value={filters.mode} options={WORK_MODES} onChange={set('mode')} />
        </div>
      )}
    </div>
  );
}
