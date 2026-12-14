// A small client for free AI chat APIs that speak the OpenAI format: Gemini first (Google AI Studio's
// free tier), then Groq when Gemini's limit for the day is used up. Keys come from GitHub secrets;
// without any key the AI is simply off and the careers-page rules work as before.
//
// The AI only ever points at things on a page (see aiPages.js); every answer is checked before use.

export const PROVIDERS = [
  {
    name: 'Gemini', keyEnv: 'GEMINI_API_KEY', modelEnv: 'AI_MODEL_GEMINI', model: 'gemini-flash-lite-latest', perMinute: 12,
    url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
  },
  {
    name: 'Groq', keyEnv: 'GROQ_API_KEY', modelEnv: 'AI_MODEL_GROQ', model: 'openai/gpt-oss-120b', perMinute: 25,
    url: 'https://api.groq.com/openai/v1/chat/completions',
  },
];
export const AI_CALLS = 150; // per run: two runs a day stay inside Gemini's free daily requests
export const TEXT_MAX = 12000; // characters of page text per request
const TIMEOUT_MS = 60000;
export const RETRY_WAIT_MS = { value: 20000 }; // after a "too many requests a minute" answer

const wait = ms => new Promise(done => setTimeout(done, ms));

/** The providers that have a key in the environment, in order. */
export function providersFromEnv(env = {}) {
  return PROVIDERS.filter(p => env[p.keyEnv]).map(p => ({ ...p, key: env[p.keyEnv], model: env[p.modelEnv] || p.model }));
}

/** The first JSON object in a reply, even with words or ``` fences around it; null if none. */
export function parseJson(text) {
  const s = String(text ?? '').trim();
  try {
    return JSON.parse(s);
  } catch { /* look inside */ }
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(s.slice(start, end + 1));
  } catch {
    return null;
  }
}

/**
 * -> { json(system, user), available, usage }. json() answers the reply's JSON object, or null when
 * the reply can't be read or no provider is left (every key used up, or the run's budget reached).
 */
export function makeAi({ providers = [], fetchImpl = fetch, maxCalls = AI_CALLS, log = () => {}, gapMs } = {}) {
  const usage = { calls: 0, max: maxCalls, used: {}, out: [], unreadable: 0, capped: false, providers: providers.map(p => p.name) };
  const last = new Map();
  let at = 0;

  const pace = async p => {
    const gap = gapMs ?? Math.ceil(60000 / p.perMinute);
    const left = (last.get(p.name) ?? -Infinity) + gap - Date.now();
    if (left > 0) await wait(left);
    last.set(p.name, Date.now());
  };

  const ask = (p, messages, jsonMode) => fetchImpl(p.url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${p.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: p.model, temperature: 0, messages, ...(jsonMode ? { response_format: { type: 'json_object' } } : {}) }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  const giveUp = (p, why) => {
    usage.out.push(`${p.name}: ${why}`);
    log(`AI: ${p.name} stopped for this run (${why})`);
    at += 1;
  };

  async function json(system, user) {
    const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
    while (at < providers.length) {
      if (usage.calls >= maxCalls) {
        usage.capped = true;
        return null;
      }
      const p = providers[at];
      let jsonMode = true;
      let retried = false;
      let res;
      for (;;) {
        await pace(p);
        usage.calls += 1;
        try {
          res = await ask(p, messages, jsonMode);
        } catch {
          return null; // no answer in time: skip this page, keep the provider
        }
        if (res.status === 429 && !retried) {
          // Often only the per-minute limit: wait once and try again.
          retried = true;
          const asked = Number(res.headers.get('retry-after')) * 1000;
          await wait(Math.min(asked > 0 ? asked : RETRY_WAIT_MS.value, 60000));
          continue;
        }
        if (res.status === 400 && jsonMode) {
          jsonMode = false; // a model that doesn't take response_format: ask again without it
          continue;
        }
        break;
      }
      if (!res.ok) {
        giveUp(p, res.status === 429 ? 'free limit reached' : `answered ${res.status}`);
        continue;
      }
      let body = null;
      try {
        body = await res.json();
      } catch { /* unreadable */ }
      usage.used[p.name] = (usage.used[p.name] || 0) + 1;
      const data = parseJson(body?.choices?.[0]?.message?.content);
      if (!data || typeof data !== 'object') usage.unreadable += 1;
      return data && typeof data === 'object' ? data : null;
    }
    return null;
  }

  return {
    json,
    usage,
    get configured() { return providers.length > 0; },
    get available() { return at < providers.length && usage.calls < maxCalls; },
  };
}

/** One line for the run summary. */
export function aiSummary(ai) {
  if (!ai?.configured) return 'AI reading: off (add GEMINI_API_KEY and/or GROQ_API_KEY as repository secrets).';
  const u = ai.usage;
  const used = Object.entries(u.used).map(([n, c]) => `${n} ${c}`).join(', ') || 'none answered';
  const notes = [...u.out, ...(u.capped ? [`the run's limit of ${u.max} requests was reached; the rest wait for the next run`] : [])];
  return `AI requests: ${u.calls} (${used})${u.unreadable ? ` · ${u.unreadable} unreadable answers` : ''}${notes.length ? ` · ${notes.join(' · ')}` : ''}`;
}
