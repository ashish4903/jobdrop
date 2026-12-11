import Link from './Link.jsx';
import SafetyNote from './SafetyNote.jsx';
import { SITE_NAME } from '../lib/config.js';

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <SafetyNote compact />
        <p className="muted small">
          {SITE_NAME} is free: no ads, no sign-up, no tracking. <Link to="/about">How it works</Link>
        </p>
      </div>
    </footer>
  );
}
