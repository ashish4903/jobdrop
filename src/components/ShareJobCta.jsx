import Link from './Link.jsx';

// Home page: an invitation to share an opening.
export default function ShareJobCta() {
  return (
    <Link to="/share" className="tell-us card">
      <span className="tell-us-emoji" aria-hidden="true">🤲</span>
      <span>
        <strong>Know an opening?</strong>
        <span className="muted"> Share it with JobDrop and it reaches everyone looking.</span>
      </span>
      <span className="tell-us-arrow" aria-hidden="true">→</span>
    </Link>
  );
}
