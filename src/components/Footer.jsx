import Link from './Link.jsx';
import SafetyNote from './SafetyNote.jsx';
import { SITE_NAME } from '../lib/config.js';

// Job pages show the full safety note themselves.
export default function Footer({ page }) {
  return (
    <footer className="site-footer">
      <div className="wrap">
        {page !== 'job' && <SafetyNote compact />}
        <p className="muted small">
          {SITE_NAME} is free: no ads, no sign-up, no tracking. <Link to="/about">How it works</Link>
        </p>
      </div>
    </footer>
  );
}
