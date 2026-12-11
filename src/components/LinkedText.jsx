import { safeUrl } from '../lib/jobs.js';

const URL_RE = /(https:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/g;

/** Plain text (never HTML) with https links made clickable. */
export default function LinkedText({ text }) {
  const parts = String(text || '').split(URL_RE);
  return parts.map((part, i) => {
    const href = i % 2 === 1 ? safeUrl(part) : '';
    return href
      ? <a key={i} href={href} target="_blank" rel="noopener noreferrer nofollow ugc">{part}</a>
      : part;
  });
}
