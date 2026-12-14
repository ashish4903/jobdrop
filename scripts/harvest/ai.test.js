// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { PROVIDERS, RETRY_WAIT_MS, aiSummary, makeAi, parseJson, providersFromEnv } from './ai.js';

RETRY_WAIT_MS.value = 0;

const reply = content => Response.json({ choices: [{ message: { content } }] });
const providers = providersFromEnv({ GEMINI_API_KEY: 'g-key', GROQ_API_KEY: 'q-key' });

// A fake chat API: answers(providerUrl, body) -> Response.
function fakeApi(answer) {
  const calls = [];
  const fetchImpl = vi.fn(async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body, auth: init.headers.Authorization });
    return answer(url, body, calls.length);
  });
  return { fetchImpl, calls };
}
const isGemini = url => url === PROVIDERS[0].url;

describe('providersFromEnv', () => {
  it('uses only the providers with a key, Gemini first, with optional model names', () => {
    expect(providersFromEnv({}).map(p => p.name)).toEqual([]);
    expect(providersFromEnv({ GROQ_API_KEY: 'q' }).map(p => p.name)).toEqual(['Groq']);
    expect(providers.map(p => [p.name, p.model])).toEqual([['Gemini', 'gemini-flash-lite-latest'], ['Groq', 'openai/gpt-oss-120b']]);
    expect(providersFromEnv({ GEMINI_API_KEY: 'g', AI_MODEL_GEMINI: 'gemini-flash-latest' })[0].model).toBe('gemini-flash-latest');
  });
});

describe('parseJson', () => {
  it('reads a JSON object even with words or fences around it', () => {
    expect(parseJson('{"a":1}')).toEqual({ a: 1 });
    expect(parseJson('Sure! ```json\n{"jobs":[1,2]}\n``` Hope that helps.')).toEqual({ jobs: [1, 2] });
    expect(parseJson('no json here')).toBeNull();
    expect(parseJson('{broken')).toBeNull();
    expect(parseJson(undefined)).toBeNull();
  });
});

describe('makeAi', () => {
  it('asks Gemini first for a JSON answer at temperature 0', async () => {
    const { fetchImpl, calls } = fakeApi(() => reply('{"ok":true}'));
    const ai = makeAi({ providers, fetchImpl, gapMs: 0 });
    expect(await ai.json('system', 'user')).toEqual({ ok: true });
    expect(calls[0].url).toBe(PROVIDERS[0].url);
    expect(calls[0].auth).toBe('Bearer g-key');
    expect(calls[0].body).toMatchObject({ model: 'gemini-flash-lite-latest', temperature: 0, response_format: { type: 'json_object' } });
    expect(calls[0].body.messages.map(m => m.role)).toEqual(['system', 'user']);
    expect(ai.usage).toMatchObject({ calls: 1, used: { Gemini: 1 } });
  });

  it("moves to Groq for the rest of the run when Gemini's free limit is used up", async () => {
    const { fetchImpl, calls } = fakeApi(url => (isGemini(url) ? new Response('quota', { status: 429 }) : reply('{"from":"groq"}')));
    const log = vi.fn();
    const ai = makeAi({ providers, fetchImpl, gapMs: 0, log });
    expect(await ai.json('s', 'u')).toEqual({ from: 'groq' });
    expect(await ai.json('s', 'u')).toEqual({ from: 'groq' });
    // Gemini: asked, waited and asked once more, then left alone.
    expect(calls.filter(c => isGemini(c.url))).toHaveLength(2);
    expect(ai.usage.used).toEqual({ Groq: 2 });
    expect(ai.usage.out).toEqual(['Gemini: free limit reached']);
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/Gemini stopped/));
  });

  it('answers null once every provider is out, and says so', async () => {
    const { fetchImpl } = fakeApi(() => new Response('', { status: 503 }));
    const ai = makeAi({ providers, fetchImpl, gapMs: 0 });
    expect(await ai.json('s', 'u')).toBeNull();
    expect(ai.available).toBe(false);
    expect(await ai.json('s', 'u')).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("asks again without response_format when a model doesn't take it", async () => {
    const { fetchImpl, calls } = fakeApi((url, body) => (body.response_format ? new Response('bad', { status: 400 }) : reply('{"ok":1}')));
    const ai = makeAi({ providers, fetchImpl, gapMs: 0 });
    expect(await ai.json('s', 'u')).toEqual({ ok: 1 });
    expect(calls).toHaveLength(2);
    expect(calls[1].body).not.toHaveProperty('response_format');
  });

  it('stops at the run\'s budget of requests', async () => {
    const { fetchImpl } = fakeApi(() => reply('{}'));
    const ai = makeAi({ providers, fetchImpl, gapMs: 0, maxCalls: 2 });
    await ai.json('s', 'u');
    await ai.json('s', 'u');
    expect(await ai.json('s', 'u')).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(ai.usage.capped).toBe(true);
    expect(ai.available).toBe(false);
  });

  it('counts unreadable answers and skips a page that gets no answer', async () => {
    const { fetchImpl } = fakeApi((url, body, n) => {
      if (n === 1) throw new Error('timeout');
      return reply('I cannot help with that.');
    });
    const ai = makeAi({ providers, fetchImpl, gapMs: 0 });
    expect(await ai.json('s', 'u')).toBeNull(); // no answer: Gemini kept
    expect(await ai.json('s', 'u')).toBeNull(); // words, no JSON
    expect(ai.usage).toMatchObject({ calls: 2, unreadable: 1, out: [] });
    expect(ai.available).toBe(true);
  });

  it('keeps to the per-minute pace of each provider', async () => {
    const { fetchImpl } = fakeApi(() => reply('{}'));
    const ai = makeAi({ providers, fetchImpl, gapMs: 40 });
    const t = Date.now();
    await ai.json('s', 'u');
    await ai.json('s', 'u');
    expect(Date.now() - t).toBeGreaterThanOrEqual(35);
  });

  it('is off without keys', async () => {
    const fetchImpl = vi.fn();
    const ai = makeAi({ providers: [], fetchImpl });
    expect(ai.configured).toBe(false);
    expect(await ai.json('s', 'u')).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('aiSummary', () => {
  it('reports the requests per provider, or how to turn the AI on', async () => {
    expect(aiSummary(null)).toMatch(/off \(add GEMINI_API_KEY/);
    const { fetchImpl } = fakeApi(() => reply('{}'));
    const ai = makeAi({ providers, fetchImpl, gapMs: 0, maxCalls: 1 });
    await ai.json('s', 'u');
    await ai.json('s', 'u');
    expect(aiSummary(ai)).toBe("AI requests: 1 (Gemini 1) · the run's limit of 1 requests was reached; the rest wait for the next run");
  });
});
