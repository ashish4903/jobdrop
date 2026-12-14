// Finds the job board behind a company's careers page: opens the page once and looks for links to
// Greenhouse, Lever, Ashby, SmartRecruiters or CareerPuck in its HTML. Pattern matching only.
//
// This fetches a link someone typed, so it is fenced in: https on the normal port, public host names
// only (no IP addresses, no local names, and the name must not resolve to a private address), at most
// 3 redirects with each one checked again, an 8-second limit, HTML only and at most 2 MB read.
// The answer is only the boards found and the name of an unsupported hiring system, never the page.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { findBoards, findSystem, parseBoardLink } from '../../src/lib/boards.js';

export const MAX_BYTES = 2 * 1024 * 1024;
export const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 8000;
const LOCAL_NAME = /(^|\.)(localhost|local|localdomain|internal|intranet|lan|home|corp|private|test|invalid|example)$/i;

export class DetectError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Private, loopback, link-local and other non-public addresses. */
export function isPrivateAddress(address) {
  const ip = String(address || '').toLowerCase().replace(/^::ffff:/, '');
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224
      || (a === 100 && b >= 64 && b <= 127) // carrier-grade NAT
      || (a === 169 && b === 254) // link-local, cloud metadata
      || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168)
      || (a === 192 && b === 0)
      || (a === 198 && (b === 18 || b === 19));
  }
  if (isIP(ip) === 6) {
    return ip === '::' || ip === '::1' || /^f[cd]/.test(ip) || /^fe[89ab]/.test(ip) || /^ff/.test(ip);
  }
  return true;
}

/** A typed link -> a URL that is safe to open, or a DetectError(400). */
export function checkPageUrl(raw) {
  const text = String(raw || '').trim();
  if (!text || text.length > 2000) throw new DetectError(400, 'Paste the link to a careers page.');
  let u;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    throw new DetectError(400, "That doesn't look like a link.");
  }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== 'https:') throw new DetectError(400, 'Use an https:// link.');
  if (u.username || u.password || (u.port && u.port !== '443')) throw new DetectError(400, "That link can't be opened.");
  // A real public name: letters in the last part, so no IP addresses (including 127.1 or 0x7f.1).
  if (!/^[a-z0-9.-]+\.[a-z][a-z0-9-]*[a-z]$/.test(host) || LOCAL_NAME.test(host)) {
    throw new DetectError(400, 'Use the link to a public website.');
  }
  u.hash = '';
  return u;
}

async function checkHost(host, lookupImpl) {
  let addresses;
  try {
    addresses = await lookupImpl(host, { all: true });
  } catch {
    throw new DetectError(502, "Couldn't find that website.");
  }
  if (!addresses.length || addresses.some(a => isPrivateAddress(a.address))) {
    throw new DetectError(400, 'Use the link to a public website.');
  }
}

export async function readCapped(res, max = MAX_BYTES) {
  if (!res.body?.getReader) return (await res.text()).slice(0, max);
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    if (size >= max) {
      await reader.cancel().catch(() => {});
      break;
    }
  }
  const bytes = new Uint8Array(Math.min(size, max));
  let at = 0;
  for (const c of chunks) {
    const part = c.subarray(0, bytes.length - at);
    bytes.set(part, at);
    at += part.length;
    if (at >= bytes.length) break;
  }
  return new TextDecoder().decode(bytes);
}

const answer = (boards, system = '') => ({ boards, system });

/** A careers-page link -> { boards: [{ ats, slug }], system }. Throws DetectError. */
export async function detectBoards(raw, { fetchImpl = fetch, lookupImpl = lookup } = {}) {
  let url = checkPageUrl(raw);
  const direct = parseBoardLink(url.href);
  if (direct) return answer([direct]);
  if (findSystem(url.href)) return answer([], findSystem(url.href));

  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    for (let hop = 0; ; hop += 1) {
      await checkHost(url.hostname, lookupImpl);
      const res = await fetchImpl(url.href, {
        redirect: 'manual',
        signal,
        headers: { Accept: 'text/html,application/xhtml+xml', 'User-Agent': 'JobDrop job board finder' },
      });
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) throw new DetectError(502, `The page answered ${res.status}.`);
        if (hop >= MAX_REDIRECTS) throw new DetectError(502, 'That page redirects too many times.');
        let next;
        try {
          next = checkPageUrl(new URL(location, url).href);
        } catch {
          throw new DetectError(400, "That page sends you somewhere that can't be opened.");
        }
        // Many careers.acme.com links simply redirect to the board.
        const board = parseBoardLink(next.href);
        if (board) return answer([board]);
        if (findSystem(next.href)) return answer([], findSystem(next.href));
        url = next;
        continue;
      }
      if (res.status === 404) throw new DetectError(404, 'That page was not found.');
      if ([401, 403, 429].includes(res.status)) throw new DetectError(502, "That site doesn't let tools read its page.");
      if (!res.ok) throw new DetectError(502, `The page answered ${res.status}.`);
      const type = (res.headers.get('content-type') || '').toLowerCase();
      if (!/text\/html|application\/xhtml\+xml/.test(type)) throw new DetectError(422, "That link isn't a web page.");
      const html = await readCapped(res);
      const boards = findBoards(html);
      return answer(boards, boards.length ? '' : findSystem(html));
    }
  } catch (e) {
    if (e instanceof DetectError) throw e;
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw new DetectError(504, 'The page took too long to answer.');
    throw new DetectError(502, "Couldn't open that page.");
  }
}
