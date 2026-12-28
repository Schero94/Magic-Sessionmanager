'use strict';

const { validateImpersonationConfig } = require('../utils/impersonation-rules');

/**
 * Default plugin configuration.
 *
 * All time-based values are stored in MILLISECONDS at runtime.
 * Admin-UI settings (stored in plugin store) use user-facing units
 * (minutes, seconds, days) and are converted by `utils/settings-loader.js`.
 */
module.exports = {
  default: {
    debug: false,

    lastSeenRateLimit: 30 * 1000,
    inactivityTimeout: 15 * 60 * 1000,
    cleanupInterval: 30 * 60 * 1000,
    retentionDays: 90,
    maxSessionAgeDays: 30,
    maxFailedLogins: 5,
    sessionCreationGraceMs: 5000,
    cleanupUseDbDirect: false,
    rateLimitWriteMax: 10,
    rateLimitReadMax: 120,
    rateLimitWindowSeconds: 60,

    strictSessionEnforcement: false,

    enableGeolocation: true,
    enableSecurityScoring: true,
    blockSuspiciousSessions: false,
    enableGeofencing: false,
    allowedCountries: [],
    blockedCountries: [],
    geoIpProvider: 'auto',
    geoIpDatabasePath: process.env.MAGIC_SESSIONMANAGER_GEOIP_DATABASE || '',
    geoLookupFailureMode: 'auto',

    // Optional risk source: `async ({ ip, signal }) => ({ isVpn, isTor, isProxy?,
    // isHosting? })`. Off by default, because it may send addresses to another
    // service; see README "Use your own risk source".
    riskLookup: null,

    enableEmailAlerts: false,
    alertOnSuspiciousLogin: true,
    alertOnNewLocation: true,
    alertOnVpnProxy: true,

    enableWebhooks: false,
    discordWebhookUrl: '',
    slackWebhookUrl: '',

    trustedProxies: null,

    // Sign-in and session policies (4.17). Existing installations keep
    // `endOtherSessionsOnPasswordChange: false` (utils/upgrade-defaults.js).
    endOtherSessionsOnPasswordChange: true,

    // Cross-process state for pm2 cluster / several replicas. `enabled:
    // false` keeps every counter, lease and cache per process (the pre-4.10
    // behaviour). `counterStore` may supply an object with async
    // hit/peek/block/clear methods (for example backed by Redis) for the
    // lockout and rate-limit counters; see README "Running several instances".
    coordination: {
      enabled: true,
      counterStore: null,
    },
  },
  validator: (config) => {
    if (config.lastSeenRateLimit !== undefined && typeof config.lastSeenRateLimit !== 'number') {
      throw new Error('lastSeenRateLimit must be a number (milliseconds)');
    }
    if (config.inactivityTimeout !== undefined && typeof config.inactivityTimeout !== 'number') {
      throw new Error('inactivityTimeout must be a number (milliseconds)');
    }
    if (config.cleanupInterval !== undefined && typeof config.cleanupInterval !== 'number') {
      throw new Error('cleanupInterval must be a number (milliseconds)');
    }
    if (config.maxSessionAgeDays !== undefined && typeof config.maxSessionAgeDays !== 'number') {
      throw new Error('maxSessionAgeDays must be a number (days)');
    }
    if (config.retentionDays !== undefined && typeof config.retentionDays !== 'number') {
      throw new Error('retentionDays must be a number (days)');
    }
    if (
      config.strictSessionEnforcement !== undefined &&
      typeof config.strictSessionEnforcement !== 'boolean'
    ) {
      throw new Error('strictSessionEnforcement must be a boolean');
    }
    if (
      config.geoIpProvider !== undefined &&
      !['auto', 'local-mmdb', 'ipapi', 'disabled'].includes(config.geoIpProvider)
    ) {
      throw new Error('geoIpProvider must be one of: auto, local-mmdb, ipapi, disabled');
    }
    if (config.geoIpDatabasePath !== undefined && typeof config.geoIpDatabasePath !== 'string') {
      throw new Error('geoIpDatabasePath must be a string');
    }
    if (
      config.geoLookupFailureMode !== undefined &&
      !['auto', 'allow', 'block'].includes(config.geoLookupFailureMode)
    ) {
      throw new Error('geoLookupFailureMode must be one of: auto, allow, block');
    }
    if (
      config.riskLookup !== undefined &&
      config.riskLookup !== null &&
      typeof config.riskLookup !== 'function'
    ) {
      throw new Error('riskLookup must be a function');
    }
    // Frontend hand-off of impersonation (4.20): https URL on an allow-list.
    validateImpersonationConfig(config.impersonation, {
      production: process.env.NODE_ENV === 'production',
    });
    if (config.coordination !== undefined && config.coordination !== null) {
      const coordination = config.coordination;
      if (typeof coordination !== 'object' || Array.isArray(coordination)) {
        throw new Error('coordination must be an object');
      }
      if (coordination.enabled !== undefined && typeof coordination.enabled !== 'boolean') {
        throw new Error('coordination.enabled must be a boolean');
      }
      const store = coordination.counterStore;
      if (store !== undefined && store !== null) {
        const required = ['hit', 'peek', 'block', 'clear'];
        if (
          typeof store !== 'object' ||
          required.some((method) => typeof store[method] !== 'function')
        ) {
          throw new Error(
            'coordination.counterStore must implement async hit, peek, block and clear methods'
          );
        }
      }
    }
  },
};
