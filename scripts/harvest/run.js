// Entry point for the scheduled GitHub Action (.github/workflows/harvest.yml).
// Signs in to Supabase as the feed bot (a normal user listed in public.bots, never the service key)
// and runs harvest() with the bot's database calls. Needs SUPABASE_URL, SUPABASE_KEY (the public
// publishable key), BOT_EMAIL and BOT_PASSWORD in the environment. GEMINI_API_KEY and GROQ_API_KEY
// (both optional, free) turn on the AI reader for careers pages the rules can't read.
import { appendFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { makeAi, providersFromEnv } from './ai.js';
import { harvest, summary } from './harvest.js';

const need = name => {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing ${name}. See "Set up the feed bot" at the end of supabase/schema.sql.`);
    process.exit(1);
  }
  return value;
};

const supabase = createClient(need('SUPABASE_URL'), need('SUPABASE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});
const { error: signInError } = await supabase.auth.signInWithPassword({ email: need('BOT_EMAIL'), password: need('BOT_PASSWORD') });
if (signInError) {
  console.error(`The feed bot couldn't sign in: ${signInError.message}`);
  process.exit(1);
}

const rpc = async (fn, args) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
};

const db = {
  sources: () => rpc('bot_sources'),
  save: (id, roles, keys, complete, error) =>
    rpc('bot_save', { p_source: id, p_roles: roles, p_keys: keys, p_complete: complete, p_error: error }),
  siteSeen: (id, keys) => rpc('bot_site_seen', { p_source: id, p_keys: keys }),
  toPublish: () => rpc('bot_to_publish'),
  publish: (key, job) => rpc('bot_publish', { p_key: key, p_job: job }),
  closeGone: () => rpc('bot_close_gone'),
};

try {
  const log = line => console.log(line);
  const ai = makeAi({ providers: providersFromEnv(process.env), log });
  const report = await harvest({ db, log, ai });
  const text = summary(report);
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
} finally {
  await supabase.auth.signOut().catch(() => {});
}
