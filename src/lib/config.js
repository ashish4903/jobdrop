// Settings from the environment (.env locally, Vercel's settings in production).
// All of these are public by design: they end up in the browser bundle.

const env = import.meta.env;

export const SITE_NAME = 'JobDrop';

export const supabaseConfig = {
  url: env.VITE_SUPABASE_URL || '',
  anonKey: env.VITE_SUPABASE_ANON_KEY || '',
};

export const hasBackend = Boolean(supabaseConfig.url && supabaseConfig.anonKey);

/** Only an https://whatsapp.com/channel/... link is accepted; anything else hides the banner. */
export function channelUrl(value = env.VITE_WHATSAPP_CHANNEL_URL) {
  try {
    const u = new URL(String(value || ''));
    return u.protocol === 'https:' && u.hostname === 'whatsapp.com' && u.pathname.startsWith('/channel/')
      ? u.href
      : '';
  } catch {
    return '';
  }
}
