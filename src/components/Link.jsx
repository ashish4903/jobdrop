import { navigate } from '../lib/router.js';

// A normal <a> for same-site pages that switches page without a reload.
// Ctrl/Cmd-click and middle-click still open a new tab.
export default function Link({ to, children, ...rest }) {
  const onClick = e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(to);
  };
  return <a href={to} onClick={onClick} {...rest}>{children}</a>;
}
