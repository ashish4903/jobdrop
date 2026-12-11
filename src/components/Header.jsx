import Link from './Link.jsx';
import Logo from './Logo.jsx';
import { SITE_NAME } from '../lib/config.js';

export default function Header({ page }) {
  const current = name => (page === name ? 'page' : undefined);
  return (
    <header className="site-header">
      <div className="wrap header-row">
        <Link to="/" className="brand" aria-label={`${SITE_NAME} home`}>
          <Logo />
          <span>{SITE_NAME}</span>
        </Link>
        <nav aria-label="Main">
          <Link to="/" aria-current={current('home')}>Jobs</Link>
          <Link to="/about" aria-current={current('about')}>About</Link>
        </nav>
      </div>
    </header>
  );
}
