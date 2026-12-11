// Supabase client for the admin pages only (loaded on /admin, never on public pages).
import { createClient } from '@supabase/supabase-js';
import { supabaseConfig } from '../lib/config.js';

let client = null;

export function supabase() {
  if (!client) {
    client = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
      auth: {
        // Email links carry the session in the URL fragment, so a link opened in a
        // different browser or app (e.g. from Gmail on a phone) still signs in.
        flowType: 'implicit',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return client;
}
