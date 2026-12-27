import Link from './Link.jsx';
import Logo from './Logo.jsx';
import SafetyNote from './SafetyNote.jsx';
import { SITE_NAME } from '../lib/config.js';

// Job pages show the full safety note themselves.
export default function Footer({ page }) {
  return (
    <footer className="site-footer">
      <div className="wrap">
        {page !== 'job' && <SafetyNote compact />}
        <div className="footer-row">
          <Link to="/" className="brand small-brand" aria-label={`${SITE_NAME} home`}>
            <Logo size={24} /><span>{SITE_NAME}</span>
          </Link>
          <p className="muted small">
            Free, no ads, no sign-up, no tracking cookies. Made to help people find work. <Link to="/about">How it works</Link> · <Link to="/share">Share a job</Link> · <Link to="/stories">Success stories</Link> · <Link to="/feedback">Feedback</Link>
          </p>
        </div>
      </div>
    </footer>
  );
}
