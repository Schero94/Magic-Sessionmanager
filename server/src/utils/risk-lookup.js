'use strict';

/**
 * Risk data from the host's own function: `riskLookup` in the plugin
 * configuration. It lets an installation ask any service (or its own list)
 * whether an address is a VPN or a Tor exit, without the plugin knowing or
 * preferring a provider. Off unless the host sets it: by default no address
 * leaves the server for risk data.
 *
 * An answer counts only when `isVpn` and `isTor` are both booleans. A missing
 * flag, an error or a timeout means "no risk data", never "clean".
 */

/** Time a lookup may take; it runs while a sign-in waits. */
const RISK_LOOKUP_TIMEOUT_MS = 3000;
/** How long an answer is reused for the same address. */
const RISK_LOOKUP_SUCCESS_TTL_MS = 60 * 60 * 1000;
/** How long a failed address is not asked again. */
const RISK_LOOKUP_FAILURE_TTL_MS = 60 * 1000;
/** Addresses remembered per process. */
const RISK_LOOKUP_CACHE_MAX = 1000;

/** Answers and running lookups per configured function (per process). */
const states = new WeakMap();

/**
 * Turns the answer of `riskLookup` into risk flags.
 *
 * @param {unknown} answer Return value of the host's function.
 * @returns {object|null} Flags, or null when the answer is not usable.
 */
function normalizeRiskAnswer(answer) {
  if (!answer || typeof answer !== 'object') return null;
  if (typeof answer.isVpn !== 'boolean' || typeof answer.isTor !== 'boolean') return null;
  const isProxy = answer.isProxy === true;
  const isHosting = answer.isHosting === true;
  return {
    isAnonymous: answer.isVpn || answer.isTor || isProxy,
    isVpn: answer.isVpn,
    isPublicProxy: false,
    isResidentialProxy: false,
    isProxy,
    isTor: answer.isTor,
    isHosting,
    isThreat: false,
  };
}

/**
 * Calls the host's function with a time limit.
 *
 * @param {(input: {ip: string, signal: AbortSignal}) => unknown} riskLookup Host function.
 * @param {string} ip Normalized IP address.
 * @param {number} timeoutMs Time limit.
 * @returns {Promise<{status: 'ok', flags: object}|{status: 'error', name: string}>} Result.
 */
async function callRiskLookup(riskLookup, ip, timeoutMs) {
  const controller = new AbortController();
  let timer;
  try {
    const timeout = new Promise((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(Object.assign(new Error('riskLookup timed out'), { name: 'TimeoutError' }));
        controller.abort();
      }, timeoutMs);
    });
    const answer = await Promise.race([
      Promise.resolve().then(() => riskLookup({ ip, signal: controller.signal })),
      timeout,
    ]);
    const flags = normalizeRiskAnswer(answer);
    return flags ? { status: 'ok', flags } : { status: 'error', name: 'InvalidAnswer' };
  } catch (error) {
    return { status: 'error', name: error?.name || 'Error' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Asks the host's function about an address. Answers are kept in memory, so
 * showing sessions does not ask again, and parallel questions about one
 * address share one call.
 *
 * @param {Function} riskLookup Host function.
 * @param {string} ip Normalized IP address.
 * @param {{timeoutMs?: number, now?: () => number, onError?: (name: string) => void}} [options]
 *   Time limit, clock, and a callback for each failed call (error name only).
 * @returns {Promise<{status: 'ok', flags: object}|{status: 'error', name: string}>} Result.
 * @sideeffect Runs host code, which may send the address to another service.
 */
async function lookupCustomRisk(riskLookup, ip, options = {}) {
  const { timeoutMs = RISK_LOOKUP_TIMEOUT_MS, now = Date.now, onError } = options;
  let state = states.get(riskLookup);
  if (!state) {
    state = { cache: new Map(), running: new Map() };
    states.set(riskLookup, state);
  }
  const { cache, running } = state;

  const cached = cache.get(ip);
  if (cached && cached.expiresAt > now()) return cached.result;
  if (running.has(ip)) return running.get(ip);

  const lookup = callRiskLookup(riskLookup, ip, timeoutMs).then((result) => {
    const ttl = result.status === 'ok' ? RISK_LOOKUP_SUCCESS_TTL_MS : RISK_LOOKUP_FAILURE_TTL_MS;
    cache.delete(ip);
    cache.set(ip, { result, expiresAt: now() + ttl });
    // Oldest entry first: a Map keeps insertion order.
    if (cache.size > RISK_LOOKUP_CACHE_MAX) cache.delete(cache.keys().next().value);
    if (result.status === 'error') onError?.(result.name);
    return result;
  });
  running.set(ip, lookup);
  try {
    return await lookup;
  } finally {
    running.delete(ip);
  }
}

module.exports = {
  RISK_LOOKUP_CACHE_MAX,
  RISK_LOOKUP_FAILURE_TTL_MS,
  RISK_LOOKUP_SUCCESS_TTL_MS,
  RISK_LOOKUP_TIMEOUT_MS,
  lookupCustomRisk,
  normalizeRiskAnswer,
};
