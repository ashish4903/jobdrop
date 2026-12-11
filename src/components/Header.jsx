import Link from './Link.jsx';
import Logo from './Logo.jsx';
import Icon from './Icon.jsx';
import { SITE_NAME } from '../lib/config.js';
import { useAdminHint, useSaved } from '../lib/saved.js';

export default function Header({ page }) {
  const current = name => (page === name ? 'page' : undefined);
  const saved = useSaved().length;
  const admin = useAdminHint();
  return (
    <header className="site-header">
      <div className="wrap header-row">
        <Link to="/" className="brand" aria-label={`${SITE_NAME} home`}>
          <Logo />
          <span>{SITE_NAME}</span>
        </Link>
        <nav aria-label="Main">
          <Link to="/" aria-current={current('home')}>Jobs</Link>
          <Link to="/saved" aria-current={current('saved')} aria-label={`Saved jobs${saved ? ` (${saved})` : ''}`} className="nav-saved">
            <Icon name="heart" size={17} /><span className="nav-label">Saved</span>{saved > 0 && <span className="nav-count">{saved}</span>}
          </Link>
          <Link to="/about" aria-current={current('about')}>About</Link>
          {admin && <Link to="/admin" aria-current={current('admin')} className="nav-admin" aria-label="Admin"><Icon name="lock" size={16} /><span className="nav-label">Admin</span></Link>}
        </nav>
      </div>
    </header>
  );
}
