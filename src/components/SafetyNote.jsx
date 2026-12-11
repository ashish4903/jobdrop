import Icon from './Icon.jsx';

// Fake job offers that ask for money are common. Shown on every job page and in the footer.
export default function SafetyNote({ compact = false }) {
  return (
    <aside className={compact ? 'safety compact' : 'safety'} role="note">
      <span className="safety-icon"><Icon name="shield" size={compact ? 18 : 22} /></span>
      <p>
        <strong>Stay safe:</strong> JobDrop never charges for jobs. Never pay anyone to get a job,
        and never share OTPs or bank details while applying.
      </p>
    </aside>
  );
}
