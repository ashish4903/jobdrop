import { toggleSaved, useSaved } from '../lib/saved.js';
import Icon from './Icon.jsx';

// A heart that saves a job on this device only.
export default function SaveButton({ job, withLabel = false }) {
  const saved = useSaved().includes(job.id);
  const label = saved ? `Remove ${job.title} from saved jobs` : `Save ${job.title}`;
  return (
    <button type="button" className={saved ? 'save-button on' : 'save-button'} aria-pressed={saved}
      aria-label={withLabel ? undefined : label} title={saved ? 'Saved' : 'Save for later'}
      onClick={e => { e.preventDefault(); e.stopPropagation(); toggleSaved(job.id); }}>
      <Icon name="heart" size={20} />
      {withLabel && <span>{saved ? 'Saved' : 'Save'}</span>}
    </button>
  );
}
