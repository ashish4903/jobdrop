import { channelUrl } from '../lib/config.js';

// "Join our WhatsApp Channel". Hidden until a channel link is configured.
export default function ChannelBanner() {
  const url = channelUrl();
  if (!url) return null;
  return (
    <aside className="channel">
      <p>Get new openings on WhatsApp.</p>
      <a className="button small" href={url} target="_blank" rel="noopener noreferrer">Join the channel</a>
    </aside>
  );
}
