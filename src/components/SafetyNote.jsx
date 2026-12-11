// Fake job offers that ask for money are common. Shown on every job page and in the footer.
export default function SafetyNote({ compact = false }) {
  return (
    <p className={compact ? 'safety compact' : 'safety'} role="note">
      <strong>Stay safe:</strong> JobDrop never charges for jobs. Never pay anyone to get a job,
      and never share OTPs or bank details while applying.
    </p>
  );
}
