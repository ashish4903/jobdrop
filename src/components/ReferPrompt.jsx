import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon.jsx';
import { whatsappUrl } from '../lib/jobs.js';
import { siteShareText } from '../lib/referral.js';

// Shown once someone comes back from applying: a small sheet asking them to pass JobDrop on.
export default function ReferPrompt({ onClose }) {
  const [copied, setCopied] = useState(false);
  const sheet = useRef(null);
  const origin = window.location.origin;

  useEffect(() => {
    const before = document.activeElement;
    sheet.current?.focus();
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (before instanceof HTMLElement) before.focus();
    };
  }, [onClose]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(origin);
      setCopied(true);
    } catch {
      window.prompt('Copy this link', origin);
    }
  };

  // Rendered into <body>: the page's entry animation would otherwise trap the fixed overlay.
  return createPortal(
    <div className="refer-backdrop" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <section ref={sheet} className="refer-sheet card" role="dialog" aria-modal="true" aria-labelledby="refer-title" tabIndex={-1}>
        <button type="button" className="refer-close" onClick={onClose} aria-label="Close">
          <Icon name="close" size={18} />
        </button>
        <p className="refer-emoji" aria-hidden="true">🤝</p>
        <h2 id="refer-title">Help a friend find work too</h2>
        <p className="muted">Good luck with your application! Know someone who's looking? Send them JobDrop: it's free and needs no sign-up.</p>
        <div className="share">
          <a className="button whatsapp" href={whatsappUrl(siteShareText(origin))} target="_blank" rel="noopener noreferrer" onClick={onClose}>
            <Icon name="chat" />Share on WhatsApp
          </a>
          <button type="button" className="button ghost" onClick={copy} aria-live="polite">
            <Icon name={copied ? 'check' : 'link'} />{copied ? 'Link copied' : 'Copy link'}
          </button>
        </div>
        <button type="button" className="link-button refer-later" onClick={onClose}>Not now</button>
      </section>
    </div>,
    document.body,
  );
}
