import { useState } from 'react';
import Icon from './Icon.jsx';
import { shareText, whatsappUrl } from '../lib/jobs.js';

export default function ShareButtons({ job, url }) {
  const [copied, setCopied] = useState(false);
  const text = shareText(job, url);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this link', url);
    }
  };

  const more = () => navigator.share({ title: `${job.title} at ${job.company}`, text, url }).catch(() => {});

  return (
    <div className="share">
      <a className="button whatsapp" href={whatsappUrl(text)} target="_blank" rel="noopener noreferrer">
        <Icon name="chat" />Share on WhatsApp
      </a>
      <button type="button" className="button ghost" onClick={copy} aria-live="polite">
        <Icon name={copied ? 'check' : 'link'} />{copied ? 'Link copied' : 'Copy link'}
      </button>
      {typeof navigator !== 'undefined' && navigator.share && (
        <button type="button" className="button ghost" onClick={more}>
          <Icon name="share" />More
        </button>
      )}
    </div>
  );
}
