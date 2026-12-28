'use strict';

/**
 * IP Geolocation Service.
 *
 * Uses a local MaxMind-compatible MMDB database when configured, with ipapi.co
 * kept as the legacy remote provider. The local path is preferred for firewall
 * decisions because it does not depend on network availability or API quotas.
 */

const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { getPluginSettings } = require('../utils/settings-loader');
const { getCoordinator, hashedKey } = require('../utils/coordination');
const {
  DEFAULT_GEOIP_DIRECTORY,
  resolveDatabaseTarget,
} = require('../../../scripts/geoip-updater.cjs');
const { calculateSecurityScore, getRiskLevel, noRiskData } = require('../utils/risk-data');
const { lookupRiskData } = require('../utils/risk-databases');
const { isSpecialPurposeIp } = require('../utils/special-ip-ranges');

const GEO_API_TIMEOUT_MS = 4000;
const IPAPI_SUCCESS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const IPAPI_FAILURE_CACHE_TTL_MS = 5 * 60 * 1000;
const IPAPI_RATE_LIMIT_BACKOFF_MS = 15 * 60 * 1000;
const IPAPI_RATE_LIMIT_LOG_INTERVAL_MS = 60 * 1000;
const IPAPI_MAX_CONCURRENT_REQUESTS = 4;
const IPAPI_MAX_QUEUE_SIZE = 50;
const SHARED_BACKOFF_KEY = 'geo:ipapi:backoff';
const DEFAULT_CITY_MMDB_PATH = resolveDatabaseTarget('GeoLite2-City.mmdb');
const DEFAULT_COUNTRY_MMDB_PATH = resolveDatabaseTarget('GeoLite2-Country.mmdb');
const VALID_PROVIDERS = new Set(['auto', 'local-mmdb', 'ipapi', 'disabled']);

const readerCache = new Map();
const ipapiCache = new Map();
const ipapiInFlight = new Map();
const ipapiQueue = [];
let ipapiActiveRequests = 0;
let ipapiRateLimitedUntil = 0;
let ipapiLastRateLimitLogAt = 0;

function normalizeProvider(value) {
  return VALID_PROVIDERS.has(value) ? value : 'auto';
}

/**
 * Resolves a local reader path without changing it. Download destinations use
 * the stricter dedicated-directory resolver in the updater.
 *
 * @param {unknown} value Configured local read path
 * @returns {string} Absolute local path or an empty string
 */
function normalizeDatabasePath(value) {
  if (typeof value !== 'string' || value.trim() === '') return '';

  const trimmed = value.trim();
  return path.isAbsolute(trimmed) ? trimmed : path.resolve(process.cwd(), trimmed);
}

function uniqueValues(values) {
  return [...new Set(values.filter(Boolean))];
}

/**
 * Read locations for a configured database path, in order of preference.
 *
 * - An absolute path is used as it is.
 * - A bare file name ("GeoLite2-Country.mmdb") is looked up in the plugin's
 *   GeoIP folder first, where the admin and CLI downloads write it. Up to
 *   4.14 it was resolved against the Strapi folder (process.cwd()), so a
 *   downloaded database with a custom name was never found; that location
 *   stays as a fallback for installs that put the file there.
 * - Any other relative path (a legacy value with folders) keeps its old
 *   meaning, relative to the Strapi folder. The settings API no longer
 *   accepts such values; they can only come from older stored settings or
 *   from the environment.
 *
 * @param {unknown} value Configured path or file name
 * @returns {string[]} Absolute candidate paths, preferred first
 */
function resolveConfiguredCandidates(value) {
  if (typeof value !== 'string' || value.trim() === '') return [];
  const trimmed = value.trim();
  if (path.isAbsolute(trimmed)) return [trimmed];
  const isBareName =
    trimmed !== '.' && trimmed !== '..' && !/[\\/]/.test(trimmed) && !trimmed.includes('\0');
  if (isBareName) {
    return uniqueValues([
      path.join(DEFAULT_GEOIP_DIRECTORY, trimmed),
      path.resolve(process.cwd(), trimmed),
    ]);
  }
  return [path.resolve(process.cwd(), trimmed)];
}

/**
 * Lists the selected database first, then supported environment and default
 * locations used by the read-only GeoIP provider.
 *
 * @param {object} [settings] Effective GeoIP settings
 * @returns {string[]} Candidate local database paths
 */
function resolveDatabaseCandidates(settings = {}) {
  const configured = resolveConfiguredCandidates(
    settings.geoIpDatabasePath ||
      process.env.MAGIC_SESSIONMANAGER_GEOIP_DATABASE ||
      process.env.GEOIP_DATABASE_PATH
  );

  if (configured.length > 0) return configured;

  return uniqueValues([
    normalizeDatabasePath(process.env.GEOLITE2_CITY_MMDB),
    normalizeDatabasePath(process.env.GEOIP_CITY_DATABASE_PATH),
    normalizeDatabasePath(process.env.GEOLITE2_COUNTRY_MMDB),
    normalizeDatabasePath(process.env.GEOIP_COUNTRY_DATABASE_PATH),
    DEFAULT_CITY_MMDB_PATH,
    DEFAULT_COUNTRY_MMDB_PATH,
  ]);
}

/**
 * Selects the first existing local database, falling back to the preferred
 * configured path so the caller can report a useful missing-file error.
 *
 * @param {object} [settings] Effective GeoIP settings
 * @returns {string} Selected database path or an empty string
 */
function resolveExistingDatabasePath(settings = {}) {
  const candidates = resolveDatabaseCandidates(settings);
  return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0] || '';
}

async function openLocalReader(databasePath) {
  if (readerCache.has(databasePath)) {
    return readerCache.get(databasePath);
  }

  const { Reader } = require('@maxmind/geoip2-node');
  const readerPromise = Reader.open(databasePath, {
    watchForUpdates: true,
    // Reloads a replaced file without keeping the process alive on its own.
    watchForUpdatesNonPersistent: true,
  });
  readerCache.set(databasePath, readerPromise);

  try {
    return await readerPromise;
  } catch (err) {
    readerCache.delete(databasePath);
    throw err;
  }
}

function cloneGeoData(data) {
  return data ? { ...data } : data;
}

function getCachedIpapiResult(lookupIp) {
  const cached = ipapiCache.get(lookupIp);
  if (!cached) return null;

  if (cached.expiresAt <= Date.now()) {
    ipapiCache.delete(lookupIp);
    return null;
  }

  return cloneGeoData(cached.data);
}

function cacheIpapiResult(lookupIp, data, ttlMs) {
  if (!lookupIp || !data || ttlMs <= 0) return;

  if (ipapiCache.size > 1000) {
    const oldestKey = ipapiCache.keys().next().value;
    if (oldestKey) ipapiCache.delete(oldestKey);
  }

  ipapiCache.set(lookupIp, {
    data: cloneGeoData(data),
    expiresAt: Date.now() + ttlMs,
  });
}

/**
 * Shared (cross-process) ipapi.co cache, an L2 behind `ipapiCache`. Entries
 * are keyed by a hash of the IP. Failures never break the lookup.
 *
 * @param {object} strapiInstance
 * @param {string} lookupIp
 * @returns {Promise<object|null>}
 */
async function getSharedIpapiResult(strapiInstance, lookupIp) {
  try {
    const data = await getCoordinator(strapiInstance).cacheGet(hashedKey('geo:ipapi', lookupIp));
    return data && typeof data === 'object' ? { ...data, ip: lookupIp } : null;
  } catch {
    return null;
  }
}

/**
 * Stores a result in the shared cache (best effort).
 *
 * @param {object} strapiInstance
 * @param {string} lookupIp
 * @param {object} data
 * @param {number} ttlMs
 * @returns {Promise<void>}
 */
async function shareIpapiResult(strapiInstance, lookupIp, data, ttlMs) {
  if (!lookupIp || !data || ttlMs <= 0) return;
  try {
    // The IP itself is not stored: the key is a hash and the reader puts
    // the looked-up IP back.
    const { ip: _ip, ...withoutIp } = data;
    await getCoordinator(strapiInstance).cacheSet(
      hashedKey('geo:ipapi', lookupIp),
      withoutIp,
      ttlMs
    );
  } catch {
    // best effort
  }
}

/**
 * Caches a result locally and in the shared cache.
 */
async function cacheIpapiResultEverywhere(strapiInstance, lookupIp, data, ttlMs) {
  cacheIpapiResult(lookupIp, data, ttlMs);
  await shareIpapiResult(strapiInstance, lookupIp, data, ttlMs);
}

/**
 * Reads the shared back-off deadline set by any process after an HTTP 429
 * and adopts it locally.
 *
 * @param {object} strapiInstance
 * @returns {Promise<number>} Remaining back-off in ms
 */
async function syncSharedIpapiBackoff(strapiInstance) {
  try {
    const until = Number(await getCoordinator(strapiInstance).cacheGet(SHARED_BACKOFF_KEY));
    if (Number.isFinite(until) && until > ipapiRateLimitedUntil) ipapiRateLimitedUntil = until;
  } catch {
    // local state only
  }
  return getIpapiRateLimitRemainingMs();
}

/**
 * Publishes the local back-off deadline so other processes stop calling
 * ipapi.co as well.
 *
 * @param {object} strapiInstance
 * @returns {Promise<void>}
 */
async function shareIpapiBackoff(strapiInstance) {
  const remaining = getIpapiRateLimitRemainingMs();
  if (remaining <= 0) return;
  try {
    await getCoordinator(strapiInstance).cacheSet(
      SHARED_BACKOFF_KEY,
      ipapiRateLimitedUntil,
      remaining
    );
  } catch {
    // best effort
  }
}

function getRetryAfterMs(response) {
  const retryAfter = response?.headers?.get?.('retry-after');
  if (!retryAfter) return null;

  const seconds = Number.parseInt(retryAfter, 10);
  if (Number.isFinite(seconds)) {
    return Math.max(1000, Math.min(seconds * 1000, 60 * 60 * 1000));
  }

  const retryDate = Date.parse(retryAfter);
  if (Number.isFinite(retryDate)) {
    return Math.max(1000, Math.min(retryDate - Date.now(), 60 * 60 * 1000));
  }

  return null;
}

function markIpapiRateLimited(response) {
  const backoffMs = getRetryAfterMs(response) || IPAPI_RATE_LIMIT_BACKOFF_MS;
  ipapiRateLimitedUntil = Math.max(ipapiRateLimitedUntil, Date.now() + backoffMs);
  return backoffMs;
}

function getIpapiRateLimitRemainingMs() {
  return Math.max(0, ipapiRateLimitedUntil - Date.now());
}

function logIpapiRateLimit(strapi, message) {
  const now = Date.now();
  if (now - ipapiLastRateLimitLogAt < IPAPI_RATE_LIMIT_LOG_INTERVAL_MS) return;

  ipapiLastRateLimitLogAt = now;
  strapi.log.warn(message);
}

async function acquireIpapiSlot() {
  if (ipapiActiveRequests < IPAPI_MAX_CONCURRENT_REQUESTS) {
    ipapiActiveRequests++;
    return releaseIpapiSlot;
  }

  if (ipapiQueue.length >= IPAPI_MAX_QUEUE_SIZE) {
    return null;
  }

  return new Promise((resolve) => {
    ipapiQueue.push(resolve);
  });
}

function releaseIpapiSlot() {
  ipapiActiveRequests = Math.max(0, ipapiActiveRequests - 1);

  const next = ipapiQueue.shift();
  if (next) {
    ipapiActiveRequests++;
    next(releaseIpapiSlot);
  }
}

function getName(names = {}, fallback = '') {
  return names.en || names.de || names.fr || names.es || names.pt || fallback;
}

function getReaderDatabaseType(reader, databasePath) {
  const metadataType =
    reader?.metadata?.databaseType ||
    reader?.metadata?.database_type ||
    reader?.metadata?.database_type_name;

  if (typeof metadataType === 'string' && metadataType.trim()) {
    return metadataType;
  }

  return path.basename(databasePath || '');
}

function isCityDatabase(reader, databasePath) {
  return /(?:^|[-_])City(?:\.|[-_]|$)/i.test(getReaderDatabaseType(reader, databasePath));
}

function normalizeLocalCountryResult(data, lookupIp, getCountryFlag) {
  const country = data.country || data.registeredCountry || data.representedCountry || {};
  const countryCode = country.isoCode || data.registeredCountry?.isoCode || 'XX';

  return {
    ip: lookupIp,
    country: getName(country.names, countryCode || 'Unknown'),
    country_code: countryCode,
    country_flag: getCountryFlag(countryCode),
    city: 'Unknown',
    region: 'Unknown',
    timezone: 'Unknown',
    latitude: null,
    longitude: null,
    postal: null,
    org: null,
    asn: null,
    network: data.traits?.network || null,

    // A location database has no VPN, proxy or Tor data: no risk data here.
    ...noRiskData(),

    _status: 'ok',
    _source: 'local-mmdb',
    _databaseType: 'country',
  };
}

function normalizeLocalCityResult(data, lookupIp, getCountryFlag) {
  const country = data.country || data.registeredCountry || data.representedCountry || {};
  const countryCode = country.isoCode || data.registeredCountry?.isoCode || 'XX';
  const region =
    Array.isArray(data.subdivisions) && data.subdivisions.length > 0 ? data.subdivisions[0] : null;

  return {
    ip: lookupIp,
    country: getName(country.names, countryCode || 'Unknown'),
    country_code: countryCode,
    country_flag: getCountryFlag(countryCode),
    city: getName(data.city?.names, 'Unknown'),
    region: getName(region?.names, region?.isoCode || 'Unknown'),
    timezone: data.location?.timeZone || 'Unknown',
    latitude: data.location?.latitude ?? null,
    longitude: data.location?.longitude ?? null,
    accuracyRadius: data.location?.accuracyRadius ?? null,
    postal: data.postal?.code || null,
    org: null,
    asn: null,
    network: data.traits?.network || null,

    // A location database has no VPN, proxy or Tor data: no risk data here.
    ...noRiskData(),

    _status: 'ok',
    _source: 'local-mmdb',
    _databaseType: 'city',
  };
}

/** Normalize an IP literal, including IPv4-mapped IPv6, for lookup and classification. */
function normalizeLookupIp(ipAddress) {
  if (typeof ipAddress !== 'string') return '';

  let normalized = ipAddress.trim();
  if (!normalized) return '';

  if (normalized.startsWith('[') && normalized.endsWith(']')) {
    normalized = normalized.slice(1, -1).trim();
  }

  const ipv4Mapped = normalized.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (ipv4Mapped && net.isIP(ipv4Mapped[1]) === 4) {
    return ipv4Mapped[1];
  }

  // IPv4-mapped IPv6 also permits expanded and hexadecimal representations.
  // Canonicalize before applying the existing IPv4 private-range checks.
  if (net.isIP(normalized) === 6) {
    try {
      const canonical = new URL(`http://[${normalized}]/`).hostname.slice(1, -1);
      const mapped = canonical.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
      if (mapped) {
        const high = Number.parseInt(mapped[1], 16);
        const low = Number.parseInt(mapped[2], 16);
        return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
      }
    } catch {
      // Leave other valid IPv6 forms unchanged.
    }
  }

  return normalized;
}

function parseIpv4(ip) {
  if (net.isIP(ip) !== 4) return null;

  const parts = ip.split('.').map((part) => Number(part));
  if (
    parts.length !== 4 ||
    parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  ) {
    return null;
  }

  return parts;
}

/**
 * IPv4 in a special-purpose range (see utils/special-ip-ranges.js).
 *
 * @param {string} ip Address.
 * @returns {boolean}
 */
function isPrivateIpv4(ip) {
  return Boolean(parseIpv4(ip)) && isSpecialPurposeIp(ip);
}

/**
 * IPv6 in a special-purpose range (4.17: every IANA block that is not
 * globally reachable, plus documentation and multicast; before, only
 * fc00::/7 and fe80::/10). IPv4-mapped addresses use the IPv4 rules.
 *
 * @param {string} ip Address.
 * @returns {boolean}
 */
function isPrivateIpv6(ip) {
  const mapped = normalizeLookupIp(ip);
  if (net.isIP(mapped) === 4) return isPrivateIpv4(mapped);
  return isSpecialPurposeIp(ip);
}

module.exports = ({ strapi }) => ({
  /**
   * Looks up geolocation data for an IP address.
   *
   * Returns a shape including `_status` with one of:
   *   - 'ok'           successful lookup
   *   - 'private'      private / localhost IP (no lookup needed)
   *   - 'rate_limited' remote API told us to back off
   *   - 'disabled'     provider disabled by config
   *   - 'error'        transport / parsing / local DB failure
   *
   * Consumers that enforce security policies should treat anything other than
   * 'ok' and 'private' as potentially unsafe and make their own fail-closed
   * decision.
   *
   * @param {string} ipAddress
   * @returns {Promise<object>}
   */
  async getIpInfo(ipAddress) {
    const lookupIp = normalizeLookupIp(ipAddress);

    if (!lookupIp || this.isPrivateIp(lookupIp)) {
      return {
        ip: lookupIp || ipAddress,
        country: 'Local Network',
        country_code: 'XX',
        country_flag: '',
        city: 'Localhost',
        region: 'Private Network',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        latitude: null,
        longitude: null,
        ...noRiskData(),
        riskLevel: 'None',
        _status: 'private',
        _source: 'local',
      };
    }

    if (net.isIP(lookupIp) === 0) {
      return this.getFallbackData(ipAddress, 'error', 'validation', 'Invalid IP address');
    }

    const settings = await this.getGeoSettings();
    const provider = normalizeProvider(settings.geoIpProvider);

    if (settings.enableGeolocation === false || provider === 'disabled') {
      return this.getFallbackData(lookupIp, 'disabled', 'disabled');
    }

    if (provider === 'local-mmdb') {
      return this.withRiskData(await this.getLocalMmdbIpInfo(lookupIp, settings), lookupIp);
    }

    if (provider === 'auto') {
      const databasePath = resolveExistingDatabasePath(settings);
      if (databasePath && fs.existsSync(databasePath)) {
        const localResult = await this.getLocalMmdbIpInfo(lookupIp, settings);
        if (localResult?._status === 'ok' || settings.geoLookupFailureMode === 'block') {
          return this.withRiskData(localResult, lookupIp);
        }
        strapi.log.warn(
          '[magic-sessionmanager/geolocation] Local MMDB lookup failed, falling back to ipapi.co'
        );
      }
    }

    return this.withRiskData(await this.getIpapiIpInfo(lookupIp), lookupIp);
  },

  /**
   * Location of a security log event (4.17, security review F1). Stricter
   * than getIpInfo:
   * - the caller passes the anonymised address (/24, /48); it is never the
   *   full address of an admin;
   * - with the provider `auto` (the default) or `local-mmdb` only the local
   *   MMDB file is read; there is no fallback to ipapi.co;
   * - ipapi.co is used only when the host explicitly chose `ipapi`;
   * - special-purpose addresses and a disabled lookup return null.
   *
   * @param {string} anonymizedIp Anonymised address.
   * @returns {Promise<{country: string|null, country_code: string|null, city: string|null}|null>}
   *   Location, or null when there is none.
   * @sideeffect Reads the local MMDB file; with the explicit `ipapi` provider, sends the
   *   anonymised address to ipapi.co.
   */
  async getSecurityLogLocation(anonymizedIp) {
    const lookupIp = normalizeLookupIp(anonymizedIp);
    if (!lookupIp || net.isIP(lookupIp) === 0 || this.isPrivateIp(lookupIp)) return null;
    const settings = await this.getGeoSettings();
    const provider = normalizeProvider(settings.geoIpProvider);
    if (settings.enableGeolocation === false || provider === 'disabled') return null;
    let info;
    if (provider === 'ipapi') {
      info = await this.getIpapiIpInfo(lookupIp);
    } else {
      const databasePath = resolveExistingDatabasePath(settings);
      if (!databasePath || !fs.existsSync(databasePath)) return null;
      info = await this.getLocalMmdbIpInfo(lookupIp, settings);
    }
    if (!info || info._status !== 'ok') return null;
    return {
      country: info.country || null,
      country_code: info.country_code || null,
      city: info.city || null,
    };
  },

  /**
   * Adds risk data (VPN, proxy, Tor, hosting) from the local risk databases
   * or the host's `riskLookup` function to a location result. Location
   * providers have none; without a source the result keeps noRiskData().
   * Database lookups are local; only `riskLookup` can send an address on. The
   * ASN database also fills `asn` and `org` when the location provider gave none.
   *
   * @param {object} result Location lookup result.
   * @param {string} lookupIp Normalized, validated IP address.
   * @returns {Promise<object>} Result with risk fields.
   */
  async withRiskData(result, lookupIp) {
    if (!result || typeof result !== 'object') return result;
    try {
      const { asn, org, ...risk } = await lookupRiskData(lookupIp, process.env, {
        riskLookup: strapi.config?.get?.('plugin::magic-sessionmanager.riskLookup'),
        // The name only: a message could hold the address or an API key.
        onRiskLookupError: (name) =>
          strapi.log.warn('[magic-sessionmanager/geolocation] riskLookup failed:', name),
      });
      if (risk._riskStatus === 'error') {
        strapi.log.warn('[magic-sessionmanager/geolocation] Risk database lookup failed');
      }
      return {
        ...result,
        ...risk,
        ...(asn && !result.asn ? { asn } : {}),
        ...(org && !result.org ? { org } : {}),
      };
    } catch (error) {
      strapi.log.warn(
        '[magic-sessionmanager/geolocation] Risk database lookup failed:',
        error?.name || 'Error'
      );
      return { ...result, ...noRiskData(), _riskStatus: 'error' };
    }
  },

  /**
   * Reads effective GEOIP provider settings.
   * @returns {Promise<object>}
   */
  async getGeoSettings() {
    try {
      return await getPluginSettings(strapi);
    } catch {
      return strapi.config.get('plugin::magic-sessionmanager') || {};
    }
  },

  /**
   * Looks up geolocation data from a local MaxMind-compatible MMDB file.
   * GeoLite2-City is preferred for city-level data; GeoLite2-Country remains
   * supported for existing installations and country-only firewall decisions.
   * @param {string} ipAddress
   * @param {object} settings
   * @returns {Promise<object>}
   */
  async getLocalMmdbIpInfo(ipAddress, settings = {}) {
    const lookupIp = normalizeLookupIp(ipAddress);
    if (!lookupIp || net.isIP(lookupIp) === 0) {
      return this.getFallbackData(ipAddress, 'error', 'validation', 'Invalid IP address');
    }

    const databasePath = resolveExistingDatabasePath(settings);

    if (!databasePath || !fs.existsSync(databasePath)) {
      return this.getFallbackData(
        ipAddress,
        'error',
        'local-mmdb',
        databasePath ? `GeoIP database not found: ${databasePath}` : 'GeoIP database path missing'
      );
    }

    try {
      const reader = await openLocalReader(databasePath);
      const useCityLookup =
        isCityDatabase(reader, databasePath) && typeof reader.city === 'function';
      const data = useCityLookup ? reader.city(lookupIp) : reader.country(lookupIp);
      const result = useCityLookup
        ? normalizeLocalCityResult(data, lookupIp, this.getCountryFlag.bind(this))
        : normalizeLocalCountryResult(data, lookupIp, this.getCountryFlag.bind(this));

      strapi.log.debug(
        `[magic-sessionmanager/geolocation] Local MMDB lookup completed (${result._databaseType})`
      );
      return result;
    } catch (error) {
      strapi.log.warn(
        '[magic-sessionmanager/geolocation] Local MMDB lookup failed:',
        error?.name || 'Error'
      );
      return this.getFallbackData(lookupIp, 'error', 'local-mmdb', error.message);
    }
  },

  /**
   * Looks up geolocation data through the legacy remote ipapi.co provider.
   * @param {string} ipAddress
   * @returns {Promise<object>}
   */
  async getIpapiIpInfo(ipAddress) {
    const lookupIp = normalizeLookupIp(ipAddress);
    if (!lookupIp || net.isIP(lookupIp) === 0) {
      return this.getFallbackData(ipAddress, 'error', 'validation', 'Invalid IP address');
    }

    const cached = getCachedIpapiResult(lookupIp);
    if (cached) return cached;

    const shared = await getSharedIpapiResult(strapi, lookupIp);
    if (shared) {
      // Keep the shared entry locally for a short time only, so its
      // remaining shared TTL is not extended.
      cacheIpapiResult(lookupIp, shared, IPAPI_FAILURE_CACHE_TTL_MS);
      return cloneGeoData(shared);
    }

    const rateLimitRemainingMs = await syncSharedIpapiBackoff(strapi);
    if (rateLimitRemainingMs > 0) {
      logIpapiRateLimit(
        strapi,
        `[magic-sessionmanager/geolocation] ipapi.co is rate-limited; skipping remote lookups for ${Math.ceil(rateLimitRemainingMs / 1000)}s`
      );
      return this.getFallbackData(
        lookupIp,
        'rate_limited',
        'ipapi',
        'Remote GeoIP provider is backing off after HTTP 429'
      );
    }

    if (ipapiInFlight.has(lookupIp)) {
      return cloneGeoData(await ipapiInFlight.get(lookupIp));
    }

    const lookupPromise = (async () => {
      const releaseSlot = await acquireIpapiSlot();
      if (!releaseSlot) {
        const fallback = this.getFallbackData(
          lookupIp,
          'rate_limited',
          'ipapi',
          'Remote GeoIP provider concurrency limit reached'
        );
        await cacheIpapiResultEverywhere(strapi, lookupIp, fallback, IPAPI_FAILURE_CACHE_TTL_MS);
        return fallback;
      }

      const queuedRateLimitRemainingMs = getIpapiRateLimitRemainingMs();
      if (queuedRateLimitRemainingMs > 0) {
        releaseSlot();
        logIpapiRateLimit(
          strapi,
          `[magic-sessionmanager/geolocation] ipapi.co is rate-limited; skipping remote lookups for ${Math.ceil(queuedRateLimitRemainingMs / 1000)}s`
        );
        return this.getFallbackData(
          lookupIp,
          'rate_limited',
          'ipapi',
          'Remote GeoIP provider is backing off after HTTP 429'
        );
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), GEO_API_TIMEOUT_MS);

      try {
        const response = await fetch(`https://ipapi.co/${encodeURIComponent(lookupIp)}/json/`, {
          method: 'GET',
          headers: { 'User-Agent': 'Strapi-Magic-SessionManager/1.0' },
          signal: controller.signal,
        });

        if (!response.ok) {
          const reason = response.status === 429 ? 'rate_limited' : 'error';
          if (response.status === 429) {
            const backoffMs = markIpapiRateLimited(response);
            await shareIpapiBackoff(strapi);
            logIpapiRateLimit(
              strapi,
              `[magic-sessionmanager/geolocation] API returned HTTP 429; backing off ipapi.co lookups for ${Math.ceil(backoffMs / 1000)}s`
            );
          } else {
            strapi.log.warn(
              `[magic-sessionmanager/geolocation] API returned HTTP ${response.status}`
            );
          }

          const fallback = this.getFallbackData(
            lookupIp,
            reason,
            'ipapi',
            `HTTP ${response.status}`
          );
          await cacheIpapiResultEverywhere(strapi, lookupIp, fallback, IPAPI_FAILURE_CACHE_TTL_MS);
          return fallback;
        }

        const data = await response.json();

        if (data.error) {
          const reason = /rate/i.test(data.reason || '') ? 'rate_limited' : 'error';
          if (reason === 'rate_limited') {
            const backoffMs = markIpapiRateLimited();
            await shareIpapiBackoff(strapi);
            logIpapiRateLimit(
              strapi,
              `[magic-sessionmanager/geolocation] API reported rate limit; backing off ipapi.co lookups for ${Math.ceil(backoffMs / 1000)}s`
            );
          } else {
            strapi.log.warn('[magic-sessionmanager/geolocation] Provider rejected the lookup');
          }

          const fallback = this.getFallbackData(lookupIp, reason, 'ipapi', data.reason);
          await cacheIpapiResultEverywhere(strapi, lookupIp, fallback, IPAPI_FAILURE_CACHE_TTL_MS);
          return fallback;
        }

        const result = {
          ip: data.ip,
          country: data.country_name,
          country_code: data.country_code,
          country_flag: this.getCountryFlag(data.country_code),
          city: data.city,
          region: data.region,
          timezone: data.timezone,
          latitude: data.latitude,
          longitude: data.longitude,
          postal: data.postal,
          org: data.org,
          asn: data.asn,

          // ipapi.co documents no VPN, proxy or threat fields
          // (https://ipapi.co/api/), so its answer carries no risk data.
          ...noRiskData(),

          _status: 'ok',
          _source: 'ipapi',
        };

        strapi.log.debug('[magic-sessionmanager/geolocation] ipapi lookup completed');
        await cacheIpapiResultEverywhere(strapi, lookupIp, result, IPAPI_SUCCESS_CACHE_TTL_MS);

        return result;
      } catch (error) {
        const status = error?.name === 'AbortError' ? 'error' : 'error';
        strapi.log.error(
          '[magic-sessionmanager/geolocation] ipapi lookup failed:',
          error?.name || 'Error'
        );
        const fallback = this.getFallbackData(lookupIp, status, 'ipapi', error.message);
        await cacheIpapiResultEverywhere(strapi, lookupIp, fallback, IPAPI_FAILURE_CACHE_TTL_MS);
        return fallback;
      } finally {
        clearTimeout(timer);
        releaseSlot();
      }
    })();

    ipapiInFlight.set(lookupIp, lookupPromise);

    try {
      return cloneGeoData(await lookupPromise);
    } finally {
      ipapiInFlight.delete(lookupIp);
    }
  },

  /**
   * Returns a normalized security score (0-100, higher is safer).
   * @param {object} flags
   * @returns {number}
   */
  calculateSecurityScore(flags) {
    return calculateSecurityScore(flags || {});
  },

  /**
   * Maps risk indicators to a human-readable risk level.
   * @param {object} flags
   * @returns {string}
   */
  getRiskLevel(flags) {
    return getRiskLevel(flags || {});
  },

  /**
   * Converts a 2-letter ISO country code into a flag emoji.
   * @param {string} countryCode
   * @returns {string}
   */
  getCountryFlag(countryCode) {
    if (!countryCode || typeof countryCode !== 'string' || countryCode.length !== 2) return '';
    const upper = countryCode.toUpperCase();
    if (!/^[A-Z]{2}$/.test(upper)) return '';
    const codePoints = upper.split('').map((char) => 127397 + char.charCodeAt(0));
    return String.fromCodePoint(...codePoints);
  },

  /**
   * Returns true for IPs that belong to special-purpose ranges (private,
   * loopback, link-local, CGNAT, documentation, multicast, reserved; see
   * utils/special-ip-ranges.js).
   * @param {string} ip
   * @returns {boolean}
   */
  isPrivateIp(ip) {
    const normalized = normalizeLookupIp(ip);
    const lower = normalized.toLowerCase();

    if (!normalized || lower === 'unknown' || lower === 'localhost') return true;

    const version = net.isIP(normalized);
    if (version === 4) return isPrivateIpv4(normalized);
    if (version === 6) return isPrivateIpv6(normalized);

    return false;
  },

  /**
   * Fallback data used when a lookup fails. The `_status` field tells the
   * caller why the fallback was used so they can make an informed
   * fail-open/fail-closed decision.
   *
   * @param {string} ipAddress
   * @param {string} [reason]
   * @param {string} [source]
   * @param {string} [detail]
   * @returns {object}
   */
  getFallbackData(ipAddress, reason = 'error', source = 'ipapi', detail = '') {
    return {
      ip: ipAddress,
      country: 'Unknown',
      country_code: 'XX',
      country_flag: '',
      city: 'Unknown',
      region: 'Unknown',
      timezone: 'Unknown',
      latitude: null,
      longitude: null,
      ...noRiskData(),
      _status: reason,
      _source: source,
      _reason: detail,
    };
  },

  /**
   * Batch lookup helper for multiple IPs.
   * @param {Array<string>} ipAddresses
   * @returns {Promise<Array<object>>}
   */
  async batchGetIpInfo(ipAddresses) {
    const results = await Promise.all(ipAddresses.map((ip) => this.getIpInfo(ip)));
    return results;
  },
});
