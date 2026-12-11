import { channelUrl } from '../lib/config.js';

// "Join our WhatsApp Channel". Hidden until a channel link is configured.
export default function ChannelBanner() {
  const url = channelUrl();
  if (!url) return null;
  return (
    <aside className="channel">
      <span className="channel-emoji" aria-hidden="true">📲</span>
      <p><strong>Never miss an opening.</strong> Get new jobs on WhatsApp.</p>
      <a className="button small whatsapp" href={url} target="_blank" rel="noopener noreferrer">Join the channel</a>
    </aside>
  );
}
