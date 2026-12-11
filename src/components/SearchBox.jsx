import Icon from './Icon.jsx';

export default function SearchBox({ value, onChange }) {
  return (
    <form className="search" role="search" onSubmit={e => { e.preventDefault(); e.currentTarget.querySelector('input')?.blur(); }}>
      <Icon name="search" size={20} />
      <label className="sr-only" htmlFor="q">Search jobs</label>
      <input id="q" type="search" value={value || ''} onChange={e => onChange(e.target.value)}
        placeholder="Search role, company or skill" autoComplete="off" enterKeyHint="search" maxLength={80} />
      {value && (
        <button type="button" className="search-clear" aria-label="Clear search" onClick={() => onChange('')}>
          <Icon name="close" size={16} />
        </button>
      )}
    </form>
  );
}
