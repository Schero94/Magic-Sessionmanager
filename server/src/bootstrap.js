'use strict';

/**
 * Bootstrap: Mount middleware for session tracking.
 *
 * Sessions are managed via the `plugin::magic-sessionmanager.session` content
 * type using the Strapi v5 Document Service. This bootstrap also wraps the
 * users-permissions JWT verify function so ALL authenticated requests are
 * validated against the session store.
 *
 * Multi-instance deployments (pm2 cluster, several replicas) share state
 * through `utils/coordination.js`: lockout and rate-limit counters, job
 * leases, critical sections and the settings revision live in the database,
 * and session state changes use conditional (compare-and-set) updates.
 */

const getClientIp = require('./utils/getClientIp');
const {
  MIN_KEY_BYTES,
  encryptToken,
  getEncryptionKeyCheck,
  hashToken,
  isEncryptionKeyShort,
} = require('./utils/encryption');
const { createLogger } = require('./utils/logger');
const { resolveUserDocumentId } = require('./utils/resolve-user');
const { getPluginSettings, getSessionCreationGraceMs } = require('./utils/settings-loader');
const { extractBearerToken } = require('./utils/extract-token');
const { setSessionRejectionReason } = require('./utils/rejection-cache');
const { evaluateGeoFirewall } = require('./utils/geo-firewall');
const { dispatchLoginAlerts } = require('./utils/login-alerts');
const { REVOCATION_UID } = require('./utils/session-revocation');
const { getNativeSessionManager } = require('./utils/native-session-manager');
const { CONTENT_API_PERMISSIONS_VERSION } = require('./utils/content-api-permissions');
const {
  getCoordinator,
  hashedKey,
  initCoordination,
  LockTimeoutError,
} = require('./utils/coordination');
const { removeLegacyLicenseData, withPluginStoreKey } = require('./utils/plugin-store');
const {
  normalizeApiPrefix,
  toCanonicalApiPath,
  classifyJwtIssuingRequest,
  isFailedLoginTrackedPath,
  isPasswordResetRequest,
  shouldRunPreAuthGeoGuard,
} = require('./utils/auth-routes');
const {
  getRefreshCookieName,
  getIncomingRefreshToken,
  getOutgoingRefreshToken,
  stripAuthTokensFromResponse,
} = require('./utils/refresh-token');
const {
  subscribeNativeSessionCreation,
  getCreatedNativeSessions,
  findAccessTokenCandidates,
  revokeCreatedNativeSessions,
  isThenable,
} = require('./utils/native-session-capture');
const { ensureNativeTrackingSince } = require('./utils/native-only-insight');
const { installAdminActivityCapture } = require('./utils/admin-activity-capture');
const {
  createInternalTypeGuard,
  migrateSecurityLog,
  warnUnboundedProxyTrust,
} = require('./utils/security-log-hardening');
const { createLoginLockout } = require('./utils/login-lockout');
const {
  accountThresholdFor,
  inactivityTimeoutFor,
  hasRoleOverride,
  resolveLockoutPolicy,
} = require('./utils/policy-settings');
const {
  createAddressCap,
  createRefusalDedup,
  createSessionWithinLimit,
  displayIp,
  findAccountByIdentifier,
  readSignInIdentifier,
  recordUserEvent,
  refusalReasonOfGeoDecision,
} = require('./utils/sign-in-policies');
const { SECURITY_EVENTS, USER_SIGN_IN_EVENTS } = require('./utils/security-log-model');
const { applyUpgradeDefaults } = require('./utils/upgrade-defaults');
const {
  deviceKeyOf,
  isRecognizedDevice,
  requestDeviceId,
  runSignInSignals,
} = require('./utils/sign-in-signals');
const { anonymizeIp, normalizeIp } = require('./utils/admin-request-info');
const { migrateLegacyProxyTrust } = require('./utils/trusted-proxies');
const { errors: utilsErrors } = require('@strapi/utils');
const {
  classifyCallbackOutcome,
  setAuthControllerHandlers,
} = require('./utils/auth-controller-guard');
const { normalizePath } = require('./utils/impersonation-rules');

const SESSION_UID = 'plugin::magic-sessionmanager.session';
const RETENTION_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** Leases for the periodic jobs. Only the holder runs the job. */
const JOB_LEASES = Object.freeze({
  idleCleanup: 'job:idle-cleanup',
  retention: 'job:retention',
});

const JWT_WRAPPED_FLAG = Symbol.for('magic-sessionmanager.jwt.wrapped');
const deferredContentApiPermissionSetup = new WeakMap();

async function getRequestSettings(strapi, ctx) {
  let settings;
  try {
    settings = await getPluginSettings(strapi);
  } catch {
    settings = {};
  }

  if (ctx && ctx.state) {
    ctx.state.__magicSessionSettings = settings;
  }

  return settings;
}

/**
 * Removes the license key, validation time and device hash that the license
 * feature of earlier versions stored. The plugin makes no license or
 * telemetry calls, so this data has no use any more. A failure is logged and
 * does not stop the boot; the next start tries again.
 *
 * @param {object} strapi
 * @param {{info: Function, warn: Function}} log
 * @returns {Promise<void>}
 * @sideeffect Deletes plugin rows from `strapi_core_store_settings`.
 */
async function removeLegacyLicenseRows(strapi, log) {
  try {
    const removed = await removeLegacyLicenseData(strapi);
    if (removed > 0) {
      log.info(`[CLEANUP] Removed ${removed} stored value(s) of the former license feature`);
    }
  } catch (err) {
    log.warn('[CLEANUP] Could not remove former license data:', err?.name || 'Error');
  }
}

module.exports = async ({ strapi }) => {
  const log = createLogger(strapi);

  log.info('[START] Bootstrap starting...');

  // Fail fast on missing production secrets. getEncryptionKey() throws
  // when NODE_ENV=production and SESSION_ENCRYPTION_KEY is missing, so a
  // bad deploy dies here with a clear error instead of silently failing
  // later when the first encrypted-token read/write happens.
  try {
    encryptToken('self-test');
  } catch (e) {
    log.error('[BOOTSTRAP] Encryption self-check failed:', e?.name || 'Error');
    throw e;
  }

  try {
    // Shared state first: everything below may use leases, locks or counters.
    const coordinator = await initCoordination(strapi, log);

    await checkEncryptionKeyConsistency(strapi, log);
    await warnShortEncryptionKey(strapi, log);

    // `trustedProxies: true` read client-set headers up to 4.22 (security
    // review 2, H2); it is migrated to Strapi's server.proxy settings.
    try {
      await migrateLegacyProxyTrust(strapi, log);
    } catch (err) {
      log.warn('[CONFIG] trustedProxies could not be migrated:', err?.name || 'Error');
    }

    // Keeps the previous behaviour of settings whose default changed
    // (existing installations only); see utils/upgrade-defaults.js.
    try {
      await applyUpgradeDefaults(strapi, log);
    } catch (err) {
      log.warn('[UPGRADE] Previous defaults could not be kept:', err?.name || 'Error');
    }

    await ensureSessionLookupIndexes(strapi, log);

    await registerSessionAwareAuthStrategy(strapi);

    await removeLegacyLicenseRows(strapi, log);

    // Records every Users & Permissions session Strapi creates during a
    // request, so sessions from custom routes, GraphQL or other plugins can
    // be linked (see utils/native-session-capture.js).
    strapi.sessionManagerUnsubscribers = [
      ...(strapi.sessionManagerUnsubscribers || []),
      subscribeNativeSessionCreation(strapi),
    ];

    if (usesNativeRefreshSessions(strapi)) {
      try {
        await ensureNativeTrackingSince(strapi);
      } catch (err) {
        log.warn('[NATIVE] Tracking start date could not be stored:', err?.name || 'Error');
      }
    }

    const sessionService = strapi.plugin('magic-sessionmanager').service('session');

    if (!strapi.sessionManagerIntervals) {
      strapi.sessionManagerIntervals = {};
    }

    /**
     * Runs the idle cleanup when this process wins the job lease. The lease
     * lasts slightly less than one interval, so across all processes the job
     * runs about once per interval, whichever process's timer fires first.
     *
     * @param {number} intervalMs
     * @param {boolean} useDbDirect
     * @returns {Promise<void>}
     */
    const runIdleCleanupIfLeader = async (intervalMs, useDbDirect) => {
      const leaseMs = Math.max(60 * 1000, intervalMs - 30 * 1000);
      if (!(await coordinator.tryAcquireLease(JOB_LEASES.idleCleanup, leaseMs))) {
        log.debug('[CLEANUP] Another instance holds the cleanup lease; skipping this run');
        return;
      }
      const service = strapi.plugin('magic-sessionmanager').service('session');
      await service.cleanupInactiveSessions({ useDbDirect });
      try {
        await coordinator.prune();
      } catch (err) {
        log.debug('[CLEANUP] Shared counter pruning failed:', err?.name || 'Error');
      }
    };

    log.info('Running initial session cleanup...');
    try {
      const settings = await getPluginSettings(strapi);
      await runIdleCleanupIfLeader(
        Math.max(5 * 60 * 1000, settings.cleanupInterval || 30 * 60 * 1000),
        settings.cleanupUseDbDirect === true
      );
    } catch (cleanupErr) {
      log.warn('Initial cleanup failed:', cleanupErr?.name || 'Error');
    }

    // Schedule the idle-session cleanup using setTimeout recursion instead
    // of setInterval, so that changes to `settings.cleanupInterval` take
    // effect on the next scheduled tick rather than requiring a restart.
    // The minimum is clamped to 5 minutes to avoid pathological configs
    // from turning the job into a hot loop. Every process keeps a timer, but
    // only the lease holder does the work.
    const scheduleIdleCleanup = async () => {
      let intervalMs = 30 * 60 * 1000;
      let useDbDirect = false;
      try {
        const settings = await getPluginSettings(strapi);
        intervalMs = Math.max(5 * 60 * 1000, settings.cleanupInterval || intervalMs);
        useDbDirect = settings.cleanupUseDbDirect === true;
      } catch {
        // use defaults
      }

      const handle = setTimeout(async () => {
        try {
          await runIdleCleanupIfLeader(intervalMs, useDbDirect);
        } catch (err) {
          log.error('Periodic cleanup error:', err?.name || 'Error');
        }
        scheduleIdleCleanup();
      }, intervalMs);

      strapi.sessionManagerIntervals.cleanupTimeout = handle;
    };
    await scheduleIdleCleanup();

    // Separate scheduler for retention (permanently-delete inactive sessions
    // older than settings.retentionDays). It runs at most once per day across
    // all processes: the lease lasts 23 hours.
    const scheduleRetention = async () => {
      let useDbDirect = false;
      try {
        const settings = await getPluginSettings(strapi);
        useDbDirect = settings.cleanupUseDbDirect === true;
      } catch {
        // use defaults
      }

      const handle = setTimeout(async () => {
        try {
          await runRetentionIfLeader(useDbDirect);
        } catch (err) {
          log.error('Retention cleanup error:', err?.name || 'Error');
        }
        scheduleRetention();
      }, RETENTION_INTERVAL_MS);

      strapi.sessionManagerIntervals.retentionTimeout = handle;
    };

    /**
     * Runs retention when this process wins the daily retention lease.
     *
     * @param {boolean} useDbDirect
     * @returns {Promise<void>}
     */
    const runRetentionIfLeader = async (useDbDirect) => {
      const leaseMs = RETENTION_INTERVAL_MS - 60 * 60 * 1000;
      if (!(await coordinator.tryAcquireLease(JOB_LEASES.retention, leaseMs))) {
        log.debug('[RETENTION] Another instance holds the retention lease; skipping this run');
        return;
      }
      const service = strapi.plugin('magic-sessionmanager').service('session');
      await service.deleteOldSessions({ useDbDirect });
    };

    // Delay the first retention run by 5 minutes so Strapi bootstrap is
    // fully settled and we do not compete with startup DB activity. Before
    // the lease existed every boot ran retention once 5 minutes later; the
    // lease keeps that at one run per day for the whole cluster.
    strapi.sessionManagerIntervals.retentionStartup = setTimeout(
      async () => {
        try {
          const settings = await getPluginSettings(strapi);
          await runRetentionIfLeader(settings.cleanupUseDbDirect === true);
        } catch (err) {
          log.error('Retention cleanup error:', err?.name || 'Error');
        }
        scheduleRetention();
      },
      5 * 60 * 1000
    );

    log.info('[TIME] Dynamic cleanup + retention scheduled');

    // Impersonation (4.20): first, so a request made with an impersonation
    // credential is refused before any sign-in interceptor acts on it. The
    // sweep ends expired impersonations (and all of them while the switch is
    // off); ending is atomic, so several processes can run it.
    strapi.server.use(require('./middlewares/impersonation-guard')({}, { strapi }));
    // Sign in as another admin (4.23): read-only unless changes were allowed,
    // never identity or token changes, every change recorded for the real
    // admin, and `/admin/logout` ends the impersonation only.
    strapi.server.use(require('./middlewares/admin-impersonation-guard')({}, { strapi }));
    const impersonationSweep = setInterval(() => {
      strapi
        .plugin('magic-sessionmanager')
        .service('impersonation')
        .sweep()
        .catch((err) => log.warn('[IMPERSONATION] Sweep failed:', err?.name || 'Error'));
    }, 30 * 1000);
    impersonationSweep.unref?.();
    strapi.sessionManagerIntervals.impersonationSweep = impersonationSweep;
    strapi.plugin('magic-sessionmanager').service('impersonation').checkHandoffSetup();

    const geoCheck = mountPreLoginGeoGuard({ strapi, log });

    // Mounted BEFORE the login interceptor so a locked-out IP is short-
    // circuited before we hit the auth handler. The lockout is a no-op
    // when settings.maxFailedLogins is 0.
    const lockoutGuard = mountFailedLoginLockout({ strapi, log });
    // Users & Permissions `auth.callback` (REST on any path spelling and the
    // GraphQL `login` mutation) and the other actions that start a session
    // run the same checks inside the controller (security review 2, M1).
    connectAuthControllerGuard({ strapi, geoCheck, lockoutGuard });

    mountLogoutRoute({ strapi, log, sessionService });

    mountLoginInterceptor({ strapi, log, sessionService });

    mountRefreshTokenInterceptor({ strapi, log, sessionService });

    mountLogoutInterceptor({ strapi, log, sessionService });

    // Mount response decorator BEFORE last-seen so it wraps every request
    // and can write a structured reason header/body on 401s produced by
    // downstream auth middleware.
    strapi.server.use(require('./middlewares/session-rejection-headers')({}, { strapi }));
    log.info('[SUCCESS] Session-rejection-headers middleware mounted');

    strapi.server.use(require('./middlewares/last-seen')({ strapi, sessionService }));
    log.info('[SUCCESS] LastSeen middleware mounted');

    // The plugin's internal types answer 404 in the Content Manager admin
    // API, also for roles a Super Admin granted explorer permissions (4.17).
    strapi.server.use(createInternalTypeGuard());
    warnUnboundedProxyTrust(strapi, log);

    // Admin sign-in history and Content Manager activity (4.15). The
    // retention job runs on one process per day (lease).
    const runExclusive = async (name, leaseMs, job) => {
      if (await coordinator.tryAcquireLease(name, leaseMs)) await job();
    };
    strapi.sessionManagerAdminActivityUninstall = installAdminActivityCapture(strapi, {
      log,
      runExclusive,
    });
    log.info('[SUCCESS] Admin activity capture mounted');

    // One-time security log migrations (4.17): retention below 7 days is
    // raised to 7; stored entry titles are removed. Idempotent; the daily
    // retention job finishes what one run leaves.
    try {
      await runExclusive('job:security-log-migrations', 10 * 60 * 1000, async () => {
        await migrateSecurityLog(strapi, log);
      });
    } catch (err) {
      log.warn('[security-log] Migration failed:', err?.name || 'Error');
    }

    const contentApiPermissionsReady = await ensureContentApiPermissions(strapi, log);
    mountDeferredContentApiPermissionRetry({
      strapi,
      log,
      initiallyReady: contentApiPermissionsReady,
    });

    log.info('[SUCCESS] Bootstrap complete');
    log.info(
      '[READY] Session Manager ready! Sessions stored in plugin::magic-sessionmanager.session'
    );
  } catch (err) {
    log.error('[ERROR] Bootstrap error:', err?.name || 'Error');
  }
};

/**
 * Detects instances that do not share the same SESSION_ENCRYPTION_KEY. Each
 * process compares an HMAC check value of its key (never the key) with the
 * value stored in the shared cache table and logs an error on mismatch, then
 * stores its own value so a deliberate key change is accepted after one
 * warning per mismatching boot.
 *
 * @param {object} strapi
 * @param {object} log
 * @returns {Promise<void>}
 */
async function checkEncryptionKeyConsistency(strapi, log) {
  const coordinator = getCoordinator(strapi);
  if (!coordinator.dialect) return;
  try {
    const current = getEncryptionKeyCheck();
    const stored = await coordinator.cacheGet('instance:encryption-key-check');
    if (stored && stored !== current) {
      log.error(
        '[CONFIG] SESSION_ENCRYPTION_KEY differs from the key another instance used. ' +
          'Set the same value on every replica and worker, otherwise stored tokens cannot be read across instances.'
      );
    }
    if (stored !== current) {
      await coordinator.cacheSet('instance:encryption-key-check', current, Infinity);
    }
  } catch (err) {
    log.debug('[CONFIG] Encryption key consistency check skipped:', err?.name || 'Error');
  }
}

/**
 * Warns loudly at every start when SESSION_ENCRYPTION_KEY is shorter than
 * 32 bytes (security review 2, hardening 9), in every environment, and
 * records `config.encryption-key.weak` in the security log once per key
 * (shared cache, keyed by the key's HMAC check value, never the key). A
 * short key is not refused: a patch or minor release must not stop an
 * existing installation from starting; the next major version will.
 *
 * @param {object} strapi Strapi instance.
 * @param {{error: Function, debug: Function}} log Plugin logger.
 * @returns {Promise<boolean>} Whether the key is short.
 * @sideeffect Logs an error line; may write one security-log event and a cache entry.
 */
async function warnShortEncryptionKey(strapi, log) {
  if (!isEncryptionKeyShort()) return false;
  log.error(
    `[SECURITY] SESSION_ENCRYPTION_KEY is shorter than ${MIN_KEY_BYTES} bytes, so stored tokens and secrets are only as safe as that short key. ` +
      'It still works in this version; the next major version will refuse to start with it. ' +
      "Generate a new key with: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\" " +
      '(changing it signs users out and needs the webhook secret entered again).'
  );
  try {
    const coordinator = getCoordinator(strapi);
    const check = getEncryptionKeyCheck();
    const marker = 'instance:weak-encryption-key-recorded';
    if ((await coordinator.cacheGet(marker)) === check) return true;
    const recorded = strapi
      .plugin('magic-sessionmanager')
      .service('security-log')
      .record({
        event: SECURITY_EVENTS.CONFIG_WEAK_KEY,
        actorType: 'system',
        targetType: 'config',
        meta: { minBytes: MIN_KEY_BYTES },
      });
    if (recorded !== false) await coordinator.cacheSet(marker, check, Infinity);
  } catch (err) {
    log.debug('[SECURITY] Weak key event not recorded:', err?.name || 'Error');
  }
  return true;
}

/**
 * Pre-login geo guard: blocks suspicious IPs BEFORE the login controller runs,
 * so no JWT/refresh token is ever generated for a blocked request.
 *
 * Fixes the "geo-block bypass" issue where a JWT was generated, stored
 * server-side and then discarded — leaving a cryptographically valid token
 * that could be abused if logged anywhere.
 *
 * @param {{strapi: object, log: object}} deps
 */
function mountPreLoginGeoGuard({ strapi, log }) {
  const shouldRecordRefusal = createRefusalDedup();
  const shouldRecordUnknownAccount = createRefusalDedup({ windowMs: 5 * 60 * 1000 });

  /**
   * Logs a refused sign-in (country rule, risky address, unavailable
   * location) when "Record failed and refused sign-ins" is on.
   *
   * @param {object} ctx Koa context.
   * @param {object} settings Merged settings.
   * @param {string} ip Client IP.
   * @param {string|null} decisionReason Geo rule reason.
   * @returns {Promise<void>}
   */
  const recordRefusal = async (ctx, settings, ip, decisionReason) => {
    if (!resolveLockoutPolicy(settings).record) return;
    const reason = refusalReasonOfGeoDecision(decisionReason);
    const identifier = readSignInIdentifier(ctx);
    if (!shouldRecordRefusal(`${reason}|${ip}|${identifier || ''}`)) return;
    const account = await findAccountByIdentifier(strapi, identifier).catch(() => null);
    if (
      !account &&
      !shouldRecordUnknownAccount(`refused|${anonymizeIp(normalizeIp(ip || '')) || 'none'}`)
    ) {
      return;
    }
    recordUserEvent(strapi, {
      event: SECURITY_EVENTS.USER_SIGN_IN_REFUSED,
      actorType: 'user',
      targetType: 'user',
      targetId: account?.documentId || null,
      ip,
      userAgent: ctx.request?.headers?.['user-agent'] || null,
      meta: { reason },
    });
  };

  /**
   * Runs the location rules for one sign-in once per request. Called by the
   * path middleware below (REST routes that start a session, any spelling)
   * and by the Users & Permissions `auth` controller wrapper (also GraphQL
   * `login`, `register`, `resetPassword`, `emailConfirmation`).
   *
   * @param {object} ctx Koa context.
   * @returns {Promise<{status: number, message: string}|null>} Refusal, or null to continue.
   * @sideeffect May record a refused sign-in; stores the lookup on ctx.state.
   */
  const check = async (ctx) => {
    if (ctx.state?.__magicSessionGeoChecked) return null;
    if (ctx.state) ctx.state.__magicSessionGeoChecked = true;

    const settings = await getRequestSettings(strapi, ctx);

    const needsGeoCheck =
      settings.blockSuspiciousSessions || settings.enableGeofencing || settings.enableGeolocation;

    if (!needsGeoCheck) return null;

    const ip = getClientIp(ctx);
    if (!ip || ip === 'unknown') return null;

    try {
      const geolocationService = strapi.plugin('magic-sessionmanager').service('geolocation');
      const geoData = await geolocationService.getIpInfo(ip);
      const decision = evaluateGeoFirewall(settings, geoData);

      if (decision.blocked) {
        log.warn(`[PRE-BLOCKED] Login rejected (${decision.reason})`);
        await recordRefusal(ctx, settings, ip, decision.reason);
        ctx.state.__magicSessionGeoData = geoData;
        return {
          status: 403,
          message: decision.reason?.startsWith('geo_lookup_unavailable:')
            ? 'Login temporarily unavailable. Please contact support.'
            : 'Login blocked for security reasons. Please contact support.',
        };
      }

      if (decision.status === 'ok') {
        ctx.state.__magicSessionGeoData = geoData;
      }
    } catch (err) {
      const failureDecision = evaluateGeoFirewall(settings, { _status: 'error' });
      if (failureDecision.blocked) {
        log.warn('[PRE-BLOCKED] Login rejected because GeoIP lookup failed');
        await recordRefusal(ctx, settings, ip, 'geo_lookup_unavailable:error');
        return {
          status: 403,
          message: 'Login temporarily unavailable. Please contact support.',
        };
      }
      log.debug('Pre-login geo guard error (allowing by configured policy):', err?.name || 'Error');
    }
    return null;
  };

  strapi.server.use(async (ctx, next) => {
    if (!shouldRunPreAuthGeoGuard(apiPathOf(strapi, ctx), ctx.method)) {
      return next();
    }
    const refusal = await check(ctx);
    if (refusal) {
      ctx.status = refusal.status;
      ctx.body = {
        error: { status: refusal.status, name: 'ForbiddenError', message: refusal.message },
      };
      return;
    }
    await next();
  });

  log.info('[SUCCESS] Pre-login geo guard mounted');
  return check;
}

/**
 * Mounts the `/api/auth/logout` route. Unlike the previous implementation, this
 * version REQUIRES a cryptographically valid JWT (or a just-expired JWT whose
 * signature is still verifiable) AND verifies that the session belongs to the
 * authenticated user before terminating.
 *
 * This closes the "anyone with a JWT can kill any session" IDOR.
 *
 * @param {{strapi: object, log: object, sessionService: object}} deps
 */
function mountLogoutRoute({ strapi, log, sessionService }) {
  const logoutPath = `${normalizeApiPrefix(strapi.config.get('api.rest.prefix', '/api'))}/auth/logout`;
  if (hasRegisteredRoute(strapi, 'POST', logoutPath)) {
    log.debug('[LOGOUT] Using the users-permissions logout route');
    return;
  }

  let jwt = null;
  try {
    jwt = require('jsonwebtoken');
  } catch {
    jwt = null;
  }

  strapi.server.routes([
    {
      method: 'POST',
      path: logoutPath,
      handler: async (ctx) => {
        try {
          const token = extractBearerToken(ctx);

          if (!token) {
            ctx.status = 401;
            ctx.body = {
              error: {
                status: 401,
                name: 'UnauthorizedError',
                message: 'Authorization token required',
              },
            };
            return;
          }

          const jwtService = strapi.plugin('users-permissions').service('jwt');
          let decoded = null;

          try {
            decoded = await jwtService.verify(token);
          } catch (verifyErr) {
            const isExpired =
              verifyErr?.name === 'TokenExpiredError' || /expired/i.test(verifyErr?.message || '');
            if (isExpired && jwt) {
              try {
                const jwtSecret = strapi.config.get('plugin::users-permissions.jwtSecret');
                if (jwtSecret) {
                  decoded = jwt.verify(token, jwtSecret, { ignoreExpiration: true });
                }
              } catch {
                decoded = null;
              }
            }
            if (!decoded) {
              ctx.status = 401;
              ctx.body = {
                error: { status: 401, name: 'UnauthorizedError', message: 'Invalid token' },
              };
              return;
            }
          }

          if (!decoded || !decoded.id) {
            ctx.status = 401;
            ctx.body = {
              error: { status: 401, name: 'UnauthorizedError', message: 'Invalid token' },
            };
            return;
          }

          const userDocumentId = await resolveUserDocumentId(strapi, decoded.id);
          if (!userDocumentId) {
            ctx.status = 401;
            ctx.body = {
              error: { status: 401, name: 'UnauthorizedError', message: 'Invalid token' },
            };
            return;
          }

          await sessionService.terminateAuthenticatedSession({
            userDocumentId,
            accessToken: token,
            refreshToken: null,
          });

          ctx.status = 200;
          ctx.body = { ok: true, message: 'Logged out successfully' };
        } catch (err) {
          log.error('Logout error:', err?.name || 'Error');
          ctx.status = 500;
          ctx.body = {
            error: { status: 500, name: 'InternalServerError', message: 'Logout failed' },
          };
        }
      },
      config: {
        auth: false,
      },
    },
  ]);

  log.info('[SUCCESS] /api/auth/logout route registered (auth-verified)');
}

/**
 * The request path mapped to Strapi's default `/api` REST prefix, so the
 * route tables in `utils/auth-routes.js` also match hosts that configure
 * another `api.rest.prefix`. Returns null for paths outside the REST API.
 *
 * @param {object} strapi
 * @param {{path: string}} ctx Koa context.
 * @returns {string|null}
 */
function apiPathOf(strapi, ctx) {
  return toCanonicalApiPath(ctx.path, strapi.config.get('api.rest.prefix', '/api'));
}

function hasRegisteredRoute(strapi, method, path) {
  try {
    const apiPrefix = strapi.config.get('api.rest.prefix', '/api');
    const directRoutes = strapi.server.listRoutes?.() || [];
    const contentRoutes = strapi.server.api?.('content-api')?.listRoutes?.() || [];

    return [...directRoutes, ...contentRoutes].some((route) => {
      const methods =
        route.methods || (Array.isArray(route.method) ? route.method : [route.method]);
      const routePaths = new Set([
        route.path,
        route.path?.startsWith(apiPrefix) ? route.path : `${apiPrefix}${route.path}`,
      ]);
      return (
        routePaths.has(path) && methods.some((value) => String(value).toUpperCase() === method)
      );
    });
  } catch {
    return false;
  }
}

function failClosedAuthResponse({ ctx, strapi, log, operation, error }) {
  stripAuthTokensFromResponse(ctx, getRefreshCookieName(strapi));
  ctx.status = 503;
  if (typeof ctx.set === 'function') ctx.set('Retry-After', '1');
  ctx.body = {
    error: {
      status: 503,
      name: 'ServiceUnavailableError',
      message: 'Authentication temporarily unavailable. Please try again.',
    },
  };
  log.error(`[AUTH-FAIL-CLOSED] ${operation}:`, error?.name || 'Error');
}

/**
 * Returns whether Users & Permissions owns token lifecycle for this request.
 * This reads configuration only and never resolves the origin during bootstrap.
 *
 * @param {object} strapi
 * @returns {boolean}
 */
function usesNativeRefreshSessions(strapi) {
  return (
    strapi.config.get('plugin::users-permissions.jwtManagement', 'legacy-support') === 'refresh'
  );
}

/**
 * Resolves the native session of an access token that was issued without a
 * refresh token in the response. Strapi's refresh-mode `jwt.issue()` creates
 * a native session but returns only the access token (GraphQL
 * `emailConfirmation`, custom login code, other plugins). The access token
 * carries the `sessionId`; the session must still be active.
 *
 * @param {object} nativeSessionManager Checked Users & Permissions session facade.
 * @param {string} accessToken Access token from the response.
 * @returns {Promise<{userId: string, sessionId: string}>}
 * @throws {Error} If the token is invalid or its session is not active.
 */
async function resolveNativeAccessSession(nativeSessionManager, accessToken) {
  const validation = await nativeSessionManager.validateAccessToken(accessToken);
  const payload = validation?.isValid ? validation.payload : null;
  if (!payload?.userId || !payload?.sessionId) {
    throw new Error('native access token could not be validated');
  }
  const sessionId = String(payload.sessionId);
  if (!(await nativeSessionManager.isSessionActive(sessionId))) {
    throw new Error('native access token belongs to no active session');
  }
  return { userId: String(payload.userId), sessionId };
}

/**
 * Validates a newly issued refresh token and resolves its canonical owner and
 * native session ID before Magic writes a metadata sidecar. When the response
 * carries no refresh token, the access token identifies the session instead.
 *
 * @param {{strapi: object, nativeSessionManager: object, refreshToken?: string|null, accessToken?: string|null, user?: object}} params
 * @returns {Promise<{userId: string, userDocumentId: string, sessionId: string}>}
 * @throws {Error} If the token, owner, or native session cannot be resolved.
 */
async function resolveNativeRefreshSession({
  strapi,
  nativeSessionManager,
  refreshToken,
  accessToken = null,
  user,
}) {
  let validation;
  if (refreshToken) {
    validation = await nativeSessionManager.validateRefreshToken(refreshToken);
    if (!validation?.isValid || !validation.userId || !validation.sessionId) {
      throw new Error('new native refresh token could not be validated');
    }
  } else if (typeof accessToken === 'string' && accessToken) {
    validation = await resolveNativeAccessSession(nativeSessionManager, accessToken);
  } else {
    throw new Error('native auth response contains no refresh token');
  }

  const userId = String(validation.userId);
  if (user?.id != null && String(user.id) !== userId) {
    throw new Error('native refresh token owner does not match the authentication response');
  }

  const resolvedUserDocumentId = await resolveUserDocumentId(strapi, userId);
  if (user?.documentId && resolvedUserDocumentId && user.documentId !== resolvedUserDocumentId) {
    throw new Error('native refresh token owner does not match the authentication response');
  }
  const userDocumentId = resolvedUserDocumentId || user?.documentId;
  if (!userDocumentId)
    throw new Error('native refresh token owner has no resolvable user documentId');

  return { userId, userDocumentId, sessionId: String(validation.sessionId) };
}

/**
 * Best-effort compensation for a native session whose Magic sidecar could not
 * be persisted. Only the exact newly issued session is revoked.
 *
 * @param {{nativeSessionManager: object, nativeSession: object, log: object}} params
 * @returns {Promise<void>}
 */
async function compensateNativeSession({ nativeSessionManager, nativeSession, log }) {
  if (!nativeSession?.userId || !nativeSession?.sessionId) return;

  try {
    const revoked = await nativeSessionManager.revokeSessionById(
      String(nativeSession.userId),
      String(nativeSession.sessionId)
    );
    if (!revoked) log.warn('[AUTH-COMPENSATION] Newly issued native session was already absent');
  } catch (err) {
    // Do not include token material or opaque native API error payloads here.
    log.error('[AUTH-COMPENSATION] Native session revocation failed:', err?.name || 'Error');
  }
}

/**
 * Failed sign-in lockout per IP address and, optionally, per account (see
 * `utils/login-lockout.js`). Thresholds, the counting window, the lock
 * duration and trusted addresses come from the settings; the defaults keep
 * the earlier behaviour (5 failures per IP within 15 minutes lock that IP for
 * 15 minutes; no account lockout).
 *
 * Counters live in the shared coordination store, keyed by SHA-256 hashes of
 * the IP and of the lower-cased account identifier, so every pm2 worker and
 * replica sees the same counts and locks; a successful sign-in clears them.
 * Failed and refused sign-ins and new locks go to the security log (switch
 * `recordUserSignInEvents`); an account lock can email the account owner.
 *
 * @param {{strapi: object, log: object}} deps
 */
function mountFailedLoginLockout({ strapi, log }) {
  const lockout = createLoginLockout(getCoordinator(strapi));
  const coordinator = getCoordinator(strapi);
  const shouldRecordRefusal = createRefusalDedup();
  // Sign-ins naming an account that does not exist are aggregated: one
  // event per anonymised client address per 5 minutes (same rule as the
  // admin sign-in history), so guessing names cannot flood the log.
  const shouldRecordUnknownAccount = createRefusalDedup({ windowMs: 5 * 60 * 1000 });
  const underAddressCap = createAddressCap();
  const unknownAccountKey = (ip) => `unknown|${anonymizeIp(normalizeIp(ip || '')) || 'none'}`;

  /**
   * Counts one sign-in attempt, refuses it while its IP or account is
   * locked, runs it, and settles the counters with its outcome.
   *
   * @param {object} ctx Koa context.
   * @param {() => Promise<unknown>} run The sign-in (next middleware or controller action).
   * @param {(thrown: unknown, ctx: object) => 'success'|'failure'|'neutral'} classify
   *   Outcome of the sign-in.
   * @param {(ctx: object, refusal: {status: number, name: string, message: string,
   *   retryAfter: number}) => unknown} refuse Writes or throws the refusal.
   * @returns {Promise<unknown>} What `run` returned, or what `refuse` returned.
   * @throws {unknown} What `run` or `refuse` threw.
   * @sideeffect Updates the shared lockout counters; may record events and send a lock email.
   */
  const guard = async (ctx, run, classify, refuse) => {
    const settings = await getRequestSettings(strapi, ctx);
    const policy = resolveLockoutPolicy(settings);
    const accountPossible = policy.accountMax > 0 || policy.accountMaxByRole;
    if (policy.ipMax <= 0 && !accountPossible && !policy.record) return run();

    const rawIp = getClientIp(ctx);
    const ip = rawIp && rawIp !== 'unknown' ? rawIp : null;
    const identifier = readSignInIdentifier(ctx);
    const userAgent = ctx.request?.headers?.['user-agent'] || null;

    // The account is looked up only when needed: before the password check
    // when a role rule decides the account threshold or the device may be
    // a known one, otherwise after a failure (for the log entry, the lock
    // list and the lock email).
    let account;
    const loadAccount = async () => {
      if (account !== undefined) return account;
      let found = null;
      if (identifier) {
        try {
          found = await findAccountByIdentifier(strapi, identifier);
        } catch (err) {
          log.debug('[LOCKOUT] Account lookup failed:', err?.name || 'Error');
        }
      }
      account = found;
      return account;
    };
    if (policy.accountMaxByRole) await loadAccount();
    const accountMax = accountThresholdFor(settings, account?.role || null);
    // A device this account has signed in with before (app-supplied device
    // id) is not refused or counted by the account lock (L1).
    let accountExempt = false;
    const deviceId = requestDeviceId(ctx);
    if (accountMax > 0 && identifier && deviceId) {
      await loadAccount();
      accountExempt = await isRecognizedDevice(strapi, account?.documentId || null, {
        userAgent,
        deviceId,
      }).catch(() => false);
    }
    const event = (name, meta) => {
      const signInFamily = USER_SIGN_IN_EVENTS.includes(name);
      if (signInFamily && !policy.record) return false;
      // At most 30 sign-in events per anonymised address and hour.
      if (signInFamily && !underAddressCap(ip)) return false;
      return recordUserEvent(strapi, {
        event: name,
        actorType: 'user',
        actorId: null,
        targetType: 'user',
        targetId: account?.documentId || null,
        ip,
        userAgent,
        meta,
      });
    };
    // A locked client that keeps trying is logged once per minute, so a
    // hammering client cannot flood the security log.
    const refusedOnce = (reason, meta) => {
      if (!policy.record) return;
      if (!account) {
        if (!shouldRecordUnknownAccount(`refused|${unknownAccountKey(ip)}`)) return;
        event(SECURITY_EVENTS.USER_SIGN_IN_REFUSED, { reason, unknownAccount: true, ...meta });
        return;
      }
      if (!shouldRecordRefusal(`${reason}|${ip || ''}|${identifier || ''}`)) return;
      event(SECURITY_EVENTS.USER_SIGN_IN_REFUSED, { reason, ...meta });
    };

    let decision;
    try {
      decision = await lockout.reserve({ ip, identifier, policy, accountMax, accountExempt });
    } catch (err) {
      log.debug('[LOCKOUT] Counter update failed:', err?.name || 'Error');
      decision = {
        outcome: 'allow',
        retryAfter: 0,
        lockedKind: null,
        reservation: { ipKey: null, ipHits: 0, accountKey: null, accountHits: 0 },
      };
    }

    if (decision.outcome === 'locked') {
      log.warn(
        `[LOCKOUT] Rejected sign-in from a locked client (${decision.retryAfter}s remaining)`
      );
      if (policy.record) await loadAccount();
      refusedOnce('lockout', { lock: decision.lockedKind });
      return refuse(ctx, {
        status: 429,
        name: 'TooManyRequestsError',
        message: 'Too many failed login attempts. Please try again later.',
        retryAfter: decision.retryAfter,
      });
    }
    if (decision.outcome === 'busy') {
      // One of several sign-ins arriving at once from one address or for one
      // account: turned away briefly, never locked.
      if (policy.record) await loadAccount();
      refusedOnce('too-many-attempts', {});
      return refuse(ctx, {
        status: 429,
        name: 'TooManyRequestsError',
        message: 'Too many login attempts at once. Please try again.',
        retryAfter: 1,
      });
    }

    // Users & Permissions reports a wrong password by THROWING a
    // ValidationError; Strapi's outer errors middleware turns it into the
    // 400 response. The outcome is therefore read from the thrown error as
    // well as from ctx, and the error is re-thrown unchanged.
    let thrown = null;
    let returned;
    try {
      returned = await run();
    } catch (err) {
      thrown = err;
    }
    const result = classify(thrown, ctx);
    if (result === 'failure') {
      const status = thrown ? statusOfThrownError(thrown) : ctx.status;
      if (policy.record || decision.reservation.accountKey) await loadAccount();
      if (account) {
        event(SECURITY_EVENTS.USER_SIGN_IN_FAILED, { status });
      } else if (shouldRecordUnknownAccount(`failed|${unknownAccountKey(ip)}`)) {
        event(SECURITY_EVENTS.USER_SIGN_IN_FAILED, { status, unknownAccount: true });
      }
    }
    try {
      const locks = await lockout.settle(decision.reservation, result, {
        policy,
        accountMax,
        display: {
          ip: displayIp(settings, ip),
          userDocumentId: account?.documentId || null,
        },
      });
      for (const lock of locks) {
        const minutes = Math.round(policy.durationMs / 60000);
        log.warn(
          `[LOCKOUT] ${lock.kind === 'ip' ? 'Client' : 'Account'} locked for ${minutes}min after ${lock.failures} failed sign-ins`
        );
        event(SECURITY_EVENTS.USER_LOCKOUT, {
          kind: lock.kind,
          failures: lock.failures,
          minutes,
        });
        if (lock.kind === 'account' && policy.notifyUser && account?.email) {
          // One lock email per account per window (L1): a stranger who keeps
          // renewing the lock cannot flood the owner's inbox.
          const mailWindowMs = Math.max(policy.windowMs, policy.durationMs);
          const sent = await coordinator
            .hit(hashedKey('lm', lock.id), mailWindowMs)
            .then((entry) => Number(entry?.hits) || 0)
            .catch(() => 1);
          if (sent === 1) {
            const notifications = strapi.plugin('magic-sessionmanager').service('notifications');
            notifications
              .sendAccountLockedEmail({
                user: account,
                minutes,
                until: lock.until,
              })
              .catch(() => {});
          }
        }
      }
    } catch (err) {
      log.debug('[LOCKOUT] Counter update failed:', err?.name || 'Error');
    }

    if (thrown) throw thrown;
    return returned;
  };

  // Sign-in routes of other plugins (Magic Link). Users & Permissions'
  // `auth.callback` is guarded inside the controller (any path, GraphQL);
  // see utils/auth-controller-guard.js. Only a 400 or 401 is a failed
  // guess here (L2): refusals by other rules (403) and 404s are not.
  strapi.server.use(async (ctx, next) => {
    if (!isFailedLoginTrackedPath(apiPathOf(strapi, ctx), ctx.method)) return next();
    return guard(ctx, next, classifyRouteOutcome, refuseOverHttp);
  });

  log.info('[SUCCESS] Failed-login lockout middleware mounted');
  return guard;
}

/**
 * Outcome of a sign-in route of another plugin: 200 with a jwt is a
 * success, 400 and 401 a failed guess, anything else neutral.
 *
 * @param {unknown} thrown Error the route threw, or null.
 * @param {object} ctx Koa context.
 * @returns {'success'|'failure'|'neutral'}
 */
function classifyRouteOutcome(thrown, ctx) {
  const status = thrown ? statusOfThrownError(thrown) : ctx.status;
  if (!thrown && status === 200 && ctx.body && ctx.body.jwt) return 'success';
  return status === 400 || status === 401 ? 'failure' : 'neutral';
}

/**
 * Writes a lockout refusal as the plugin's REST error body (unchanged since
 * 4.10) with `Retry-After`.
 *
 * @param {object} ctx Koa context.
 * @param {{status: number, name: string, message: string, retryAfter: number}} refusal Refusal.
 * @returns {void}
 */
function refuseOverHttp(ctx, refusal) {
  ctx.set('Retry-After', String(refusal.retryAfter));
  ctx.status = refusal.status;
  ctx.body = {
    error: {
      status: refusal.status,
      name: refusal.name,
      message: refusal.message,
      details: { retryAfter: refusal.retryAfter },
    },
  };
}

/**
 * Whether a request is a GraphQL operation (the GraphQL `login` mutation
 * rewrites `ctx.request.path`, so the original URL is compared).
 *
 * @param {object} strapi Strapi instance.
 * @param {object} ctx Koa context.
 * @returns {boolean}
 */
function isGraphqlRequest(strapi, ctx) {
  let endpoint = '/graphql';
  try {
    endpoint = strapi.plugin('graphql')?.config?.('endpoint') || endpoint;
  } catch {
    // default endpoint
  }
  const original = String(ctx.originalUrl || ctx.url || '').split('?')[0];
  return normalizePath(original) === normalizePath(endpoint);
}

/**
 * The checks the Users & Permissions `auth` controller wrapper runs: the
 * location check and the lockout (M1, L2, hardening 3). Over REST a refusal
 * keeps the plugin's error body; in GraphQL it is thrown as the matching
 * Strapi error so the mutation fails with that error.
 *
 * @param {{strapi: object, geoCheck: Function, lockoutGuard: Function}} deps
 * @returns {{callback: Function, newSession: Function}} Handlers.
 */
function createAuthControllerHandlers({ strapi, geoCheck, lockoutGuard }) {
  const refuse = (ctx, refusal) => {
    if (refusal.retryAfter) ctx.set('Retry-After', String(refusal.retryAfter));
    if (isGraphqlRequest(strapi, ctx)) {
      const details = refusal.retryAfter ? { retryAfter: refusal.retryAfter } : {};
      throw refusal.status === 429
        ? new utilsErrors.RateLimitError(refusal.message, details)
        : new utilsErrors.ForbiddenError(refusal.message, details);
    }
    if (refusal.status === 429) return refuseOverHttp(ctx, refusal);
    ctx.status = refusal.status;
    ctx.body = {
      error: { status: refusal.status, name: refusal.name, message: refusal.message },
    };
    return undefined;
  };
  const geoFirst = async (ctx) => {
    const refusal = await geoCheck(ctx);
    if (!refusal) return false;
    refuse(ctx, { ...refusal, name: 'ForbiddenError', retryAfter: 0 });
    return true;
  };
  return {
    async callback(ctx, run) {
      if (await geoFirst(ctx)) return undefined;
      const provider = ctx.params?.provider || 'local';
      if (provider !== 'local') return run();
      return lockoutGuard(ctx, run, classifyCallbackOutcome, refuse);
    },
    async newSession(ctx, run) {
      if (await geoFirst(ctx)) return undefined;
      return run();
    },
  };
}

/**
 * Hands the checks to the `auth` controller wrapper installed in register.
 *
 * @param {{strapi: object, geoCheck: Function, lockoutGuard: Function}} deps
 * @returns {void}
 */
function connectAuthControllerGuard(deps) {
  setAuthControllerHandlers(deps.strapi, createAuthControllerHandlers(deps));
}

/**
 * Returns the HTTP status Strapi's errors middleware will send for an error
 * thrown by a downstream handler (@strapi/core 5.61 `services/errors.js`):
 * HttpErrors carry `status`; ApplicationErrors map by class name and default
 * to 400; anything else becomes 500.
 *
 * @param {unknown} err
 * @returns {number}
 */
function statusOfThrownError(err) {
  const status = Number(err?.status ?? err?.statusCode);
  if (Number.isInteger(status) && status >= 400 && status < 600) return status;
  const byName = {
    UnauthorizedError: 401,
    ForbiddenError: 403,
    NotFoundError: 404,
    PayloadTooLargeError: 413,
    RateLimitError: 429,
    NotImplementedError: 501,
    ApplicationError: 400,
    ValidationError: 400,
    YupValidationError: 400,
    PaginationError: 400,
    PolicyError: 403,
  };
  return byName[err?.name] || 500;
}

/**
 * A plugin service, or null when it is not available (it never fails the
 * caller; used for optional integrations such as webhooks).
 *
 * @param {object} strapi Strapi instance.
 * @param {string} name Service name.
 * @returns {object|null} Service.
 */
function optionalService(strapi, name) {
  try {
    return strapi.plugin('magic-sessionmanager').service(name) || null;
  } catch {
    return null;
  }
}

/**
 * Answers a sign-in refused by the concurrent session limit (policy
 * "Refuse the new sign-in"): 403 with the stable code
 * `SESSION_LIMIT_REACHED`, and no tokens or refresh cookie.
 *
 * @param {{ctx: object, strapi: object, limit: number}} params
 * @returns {void}
 */
function refuseSessionLimit({ ctx, strapi, limit }) {
  stripAuthTokensFromResponse(ctx, getRefreshCookieName(strapi));
  ctx.status = 403;
  ctx.body = {
    data: null,
    error: {
      status: 403,
      name: 'ForbiddenError',
      message: 'Too many active sessions. Sign out on another device and try again.',
      details: { code: 'SESSION_LIMIT_REACHED', limit },
    },
  };
}

/**
 * After a successful `POST /auth/change-password`, ends every other session
 * of the user when "End other sessions after a password change" is on. The
 * current session (already rotated to the new token) stays. Throws so the
 * caller fails closed: the new token is never released while older sessions
 * stay usable.
 *
 * @param {{strapi: object, ctx: object, log: object, sessionService: object,
 *   userDocumentId: string|null, currentSessionId: string}} params
 * @returns {Promise<void>}
 * @throws {Error} When the owner is unknown or the sessions could not be ended.
 * @sideeffect Ends sessions (and native sessions) of the user; writes a log event.
 */
async function endOtherSessionsAfterPasswordChange({
  strapi,
  ctx,
  log,
  sessionService,
  userDocumentId,
  currentSessionId,
}) {
  const settings = await getPluginSettings(strapi);
  if (settings.endOtherSessionsOnPasswordChange !== true) return;
  if (!userDocumentId) throw new Error('password change owner could not be resolved');
  const { terminatedCount } = await sessionService.terminateSession({
    userId: userDocumentId,
    exceptSessionId: currentSessionId,
    reason: 'logout',
  });
  recordUserEvent(strapi, {
    event: SECURITY_EVENTS.USER_PASSWORD_CHANGE_ENDED,
    actorType: 'user',
    actorId: userDocumentId,
    targetType: 'user',
    targetId: userDocumentId,
    ip: getClientIp(ctx),
    userAgent: ctx.request?.headers?.['user-agent'] || null,
    meta: { ended: Number(terminatedCount) || 0 },
  });
  log.info('[PASSWORD] Ended the other sessions after a password change');
}

/**
 * After a successful login/MFA/OTP, creates a Magic metadata sidecar for the
 * issued session. Native refresh mode validates Strapi's refresh token and
 * links its session ID; legacy mode keeps the existing token behavior.
 * After a successful password reset every other session of the user is
 * ended before the new token is released.
 * Geo-blocking already happened in `mountPreLoginGeoGuard`.
 *
 * @param {{strapi: object, log: object, sessionService: object}} deps
 */
function mountLoginInterceptor({ strapi, log, sessionService }) {
  strapi.server.use(async (ctx, next) => {
    const apiPath = apiPathOf(strapi, ctx);
    const requestType = classifyJwtIssuingRequest(apiPath, ctx.method);
    const previousAccessToken = requestType === 'rotate-current' ? extractBearerToken(ctx) : null;
    const nativeMode = usesNativeRefreshSessions(strapi);
    await next();

    if (nativeMode && requestType === null) {
      await linkCreatedNativeSessions({ strapi, ctx, log, sessionService });
      return;
    }
    if (requestType !== 'new-session' && requestType !== 'rotate-current') return;
    if (ctx.status < 200 || ctx.status >= 300) return;
    if (!ctx.body || !ctx.body.jwt) return;

    // Refresh-mode `jwt.issue()` returns a Promise. Code that puts it into the
    // body unawaited would send `{}` as the token; resolve it so the client
    // gets the token and the session can be linked.
    if (nativeMode && isThenable(ctx.body.jwt)) {
      try {
        ctx.body.jwt = await ctx.body.jwt;
      } catch (err) {
        await compensateCreatedNativeSessions({ strapi, ctx, log });
        failClosedAuthResponse({
          ctx,
          strapi,
          log,
          operation: 'access token could not be issued',
          error: err,
        });
        return;
      }
      if (typeof ctx.body.jwt !== 'string' || !ctx.body.jwt) return;
    }

    const refreshCookieName = getRefreshCookieName(strapi);

    if (requestType === 'rotate-current') {
      if (nativeMode) {
        let nativeSessionManager;
        let nativeSession;
        try {
          if (!previousAccessToken) throw new Error('current access token is missing');
          nativeSessionManager = getNativeSessionManager(strapi);
          const newRefreshToken = getOutgoingRefreshToken(ctx, refreshCookieName);
          nativeSession = await resolveNativeRefreshSession({
            strapi,
            nativeSessionManager,
            refreshToken: newRefreshToken,
            accessToken: ctx.body.jwt,
            user: ctx.body.user || ctx.state?.user,
          });

          const matchingSession = await strapi.documents(SESSION_UID).findFirst({
            filters: { tokenHash: hashToken(previousAccessToken), isActive: true },
            fields: ['documentId'],
          });

          let currentSidecarId;
          if (matchingSession) {
            const rotated = await sessionService.rotateSessionTokens({
              sessionId: matchingSession.documentId,
              expectedAccessToken: previousAccessToken,
              accessToken: ctx.body.jwt,
              refreshToken: newRefreshToken,
              nativeSessionId: nativeSession.sessionId,
            });
            if (!rotated)
              throw new Error('current sidecar changed before native password rotation was linked');
            currentSidecarId = matchingSession.documentId;
            log.info('[PASSWORD] Native session link updated');
          } else {
            const userAgent = ctx.request.headers?.['user-agent'] || 'unknown';
            const createdSidecar = await sessionService.createSession({
              userId: nativeSession.userDocumentId,
              ip: getClientIp(ctx),
              userAgent,
              token: ctx.body.jwt,
              refreshToken: newRefreshToken,
              geoData: ctx.state?.__magicSessionGeoData || null,
              nativeSessionId: nativeSession.sessionId,
            });
            if (!createdSidecar?.documentId) {
              throw new Error('native password-change sidecar creation returned no documentId');
            }
            currentSidecarId = createdSidecar.documentId;
          }
          await endOtherSessionsAfterPasswordChange({
            strapi,
            ctx,
            log,
            sessionService,
            userDocumentId: nativeSession.userDocumentId,
            currentSessionId: currentSidecarId,
          });
        } catch (err) {
          if (nativeSessionManager && nativeSession) {
            await compensateNativeSession({ nativeSessionManager, nativeSession, log });
          }
          await compensateCreatedNativeSessions({
            strapi,
            ctx,
            log,
            except: nativeSession?.sessionId,
          });
          failClosedAuthResponse({
            ctx,
            strapi,
            log,
            operation: 'native change-password sidecar synchronization failed',
            error: err,
          });
        }
        return;
      }

      try {
        if (!previousAccessToken) throw new Error('current access token is missing');
        const matchingSession = await strapi.documents(SESSION_UID).findFirst({
          filters: {
            tokenHash: hashToken(previousAccessToken),
            isActive: true,
          },
          fields: ['documentId'],
        });
        if (!matchingSession) throw new Error('current session was not found');

        const rotated = await sessionService.rotateSessionTokens({
          sessionId: matchingSession.documentId,
          expectedAccessToken: previousAccessToken,
          accessToken: ctx.body.jwt,
          refreshToken: getOutgoingRefreshToken(ctx, refreshCookieName),
        });
        if (!rotated) throw new Error('current session changed before token rotation');
        log.info('[PASSWORD] Legacy session tokens rotated');
        const owner = await strapi.documents(SESSION_UID).findOne({
          documentId: matchingSession.documentId,
          fields: ['documentId'],
          populate: { user: { fields: ['documentId'] } },
        });
        await endOtherSessionsAfterPasswordChange({
          strapi,
          ctx,
          log,
          sessionService,
          userDocumentId: owner?.user?.documentId || null,
          currentSessionId: matchingSession.documentId,
        });
      } catch (err) {
        failClosedAuthResponse({
          ctx,
          strapi,
          log,
          operation: 'change-password rotation failed',
          error: err,
        });
      }
      return;
    }

    let nativeSessionManager;
    let nativeSession;
    try {
      const user = ctx.body.user;
      if (!user) throw new Error('authentication response contains no user');
      await getRequestSettings(strapi, ctx);
      const ip = getClientIp(ctx);
      const headers = ctx.request.headers || ctx.request.header || {};
      const userAgent = headers['user-agent'] || 'unknown';

      log.info('[CHECK] Login detected; creating end-user session metadata');

      let userDocId;
      if (nativeMode) {
        nativeSessionManager = getNativeSessionManager(strapi);
        nativeSession = await resolveNativeRefreshSession({
          strapi,
          nativeSessionManager,
          refreshToken: getOutgoingRefreshToken(ctx, refreshCookieName),
          accessToken: ctx.body.jwt,
          user,
        });
        userDocId = nativeSession.userDocumentId;
      } else {
        userDocId = user.documentId;
        if (!userDocId && user.id) {
          userDocId = await resolveUserDocumentId(strapi, user.id);
        }
      }

      if (!userDocId) {
        throw new Error(`could not resolve documentId for user ${user.id || 'unknown'}`);
      }

      const geoData = ctx.state?.__magicSessionGeoData || null;
      const requestSettings = await getPluginSettings(strapi);
      const isReset = isPasswordResetRequest(apiPath, ctx.method);

      const deviceKey = deviceKeyOf(userAgent, requestDeviceId(ctx));
      const create = () =>
        sessionService.createSession({
          userId: userDocId,
          ip,
          userAgent,
          token: ctx.body.jwt,
          refreshToken: getOutgoingRefreshToken(ctx, refreshCookieName),
          geoData,
          deviceKey,
          ...(nativeSession ? { nativeSessionId: nativeSession.sessionId } : {}),
        });
      // The concurrent session limit (off by default) is applied while the
      // new session is created, in one cluster-wide section per user. A reset
      // ends every older session below anyway.
      const limited = isReset
        ? { session: await create(), refused: false, ended: 0, limit: 0 }
        : await createSessionWithinLimit({
            strapi,
            settings: requestSettings,
            userDocumentId: userDocId,
            create,
            sessionService,
          });
      const newSession = limited.session;

      if (!newSession?.documentId) {
        throw new Error(`session creation returned no documentId for user ${userDocId}`);
      }

      if (limited.refused) {
        // The new session was ended inside the section (its native session
        // revoked); its tokens never leave the server.
        recordUserEvent(strapi, {
          event: SECURITY_EVENTS.USER_SIGN_IN_REFUSED,
          actorType: 'user',
          actorId: userDocId,
          targetType: 'user',
          targetId: userDocId,
          ip,
          userAgent,
          meta: { reason: 'session-limit', limit: limited.limit },
        });
        refuseSessionLimit({ ctx, strapi, limit: limited.limit });
        log.info('[LIMIT] Sign-in refused: the user reached the session limit');
        return;
      }
      if (limited.ended > 0) {
        recordUserEvent(strapi, {
          event: SECURITY_EVENTS.USER_SESSION_LIMIT,
          actorType: 'system',
          targetType: 'user',
          targetId: userDocId,
          ip,
          userAgent,
          meta: { ended: limited.ended, limit: limited.limit },
        });
        log.info(`[LIMIT] Ended ${limited.ended} older session(s) to stay within the limit`);
      }

      // A completed password reset must end every older session of this
      // user, including legacy JWTs that stay cryptographically valid. The
      // new session is excluded. A failure fails closed so the client never
      // receives the new token while old ones remain usable (GA-04).
      if (isReset) {
        await sessionService.terminateSession({
          userId: userDocId,
          exceptSessionId: newSession.documentId,
          reason: 'logout',
        });
        log.info('[PASSWORD] Ended older sessions after password reset');
      }

      log.info('[SUCCESS] End-user session metadata created');

      // New device and impossible travel (4.17, off by default). A failure
      // here never fails the sign-in, except the opt-in re-sign-in below.
      let signals = { reauthenticate: false };
      if (!isReset) {
        try {
          signals = await runSignInSignals({
            strapi,
            settings: requestSettings,
            user,
            userDocumentId: userDocId,
            session: newSession,
            geoData,
            deviceKey,
            userAgent: userAgent === 'unknown' ? null : userAgent,
            ip,
            record: (input) => recordUserEvent(strapi, input),
          });
        } catch (signalErr) {
          log.warn('[SIGNALS] Sign-in signals failed (non-fatal):', signalErr?.name || 'Error');
        }
      }
      if (signals.reauthenticate) {
        // "Require a new sign-in" after impossible travel: every session of
        // the user ends, including this one, and the response carries no token.
        await sessionService.terminateSession({ userId: userDocId, reason: 'manual' });
        stripAuthTokensFromResponse(ctx, getRefreshCookieName(strapi));
        ctx.status = 401;
        ctx.body = {
          data: null,
          error: {
            status: 401,
            name: 'UnauthorizedError',
            message: 'Please sign in again.',
            details: { code: 'REAUTHENTICATION_REQUIRED' },
          },
        };
        log.info('[SIGNALS] Impossible travel: every session ended, a new sign-in is required');
        return;
      }

      try {
        const settings = await getPluginSettings(strapi);
        const genericWebhook = settings.genericWebhookEnabled === true;
        if (
          !geoData ||
          !(settings.enableEmailAlerts || settings.enableWebhooks || genericWebhook)
        ) {
          return;
        }

        const notificationService = strapi.plugin('magic-sessionmanager').service('notifications');

        // New-location detection: compare to the user's previous sessions.
        // "New" is defined as never having seen this country before. We
        // swallow lookup errors because this is purely informational alerting.
        let isNewLocation = false;
        if (settings.alertOnNewLocation && (geoData.country_code || geoData.country)) {
          try {
            const normalizeCountryToken = (value) => {
              if (typeof value !== 'string') return null;
              const normalized = value.trim().toUpperCase();
              return normalized.length > 0 ? normalized : null;
            };

            const countryTokensFromGeo = (rawGeo) => {
              let parsedGeo = rawGeo;
              if (typeof rawGeo === 'string') {
                try {
                  parsedGeo = JSON.parse(rawGeo);
                } catch {
                  parsedGeo = null;
                }
              }

              if (!parsedGeo || typeof parsedGeo !== 'object') return [];

              return [parsedGeo.country_code, parsedGeo.country]
                .map(normalizeCountryToken)
                .filter(Boolean);
            };

            const previousSessions = await strapi.documents(SESSION_UID).findMany({
              filters: {
                user: { documentId: userDocId },
                documentId: { $ne: newSession.documentId },
              },
              fields: ['geoLocation'],
              sort: { loginTime: 'desc' },
              limit: 50,
            });

            const previousCountries = new Set(
              (previousSessions || []).flatMap((session) =>
                countryTokensFromGeo(session.geoLocation)
              )
            );
            const currentCountries = countryTokensFromGeo(geoData);

            if (
              currentCountries.length > 0 &&
              previousCountries.size > 0 &&
              !currentCountries.some((country) => previousCountries.has(country))
            ) {
              isNewLocation = true;
            }
          } catch (locErr) {
            log.debug('New-location check failed (non-fatal):', locErr?.name || 'Error');
          }
        }

        // Risk alerts fire only with risk data from a real source; see
        // utils/login-alerts.js and utils/risk-data.js.
        await dispatchLoginAlerts({
          settings,
          notificationService,
          user,
          session: newSession,
          geoData,
          isNewLocation,
          webhooks: optionalService(strapi, 'webhooks'),
        });
      } catch (notifErr) {
        log.warn('Notification failed:', notifErr?.name || 'Error');
      }
    } catch (err) {
      if (nativeSessionManager && nativeSession) {
        await compensateNativeSession({ nativeSessionManager, nativeSession, log });
      }
      // A failure before the session was resolved left Strapi's new session
      // without a sidecar; revoke it so the failed login leaves nothing open.
      if (nativeMode) {
        await compensateCreatedNativeSessions({
          strapi,
          ctx,
          log,
          except: nativeSession?.sessionId,
        });
      }
      failClosedAuthResponse({
        ctx,
        strapi,
        log,
        operation: 'session creation failed',
        error: err,
      });
    }
  });

  log.info('[SUCCESS] Login interceptor middleware mounted');
}

/**
 * Revokes every native session Strapi created during this request (except
 * `except`), after the plugin failed the request closed.
 *
 * @param {{strapi: object, ctx: object, log: object, except?: string|null}} params
 * @returns {Promise<void>}
 * @sideeffect Deletes native sessions created by this request.
 */
async function compensateCreatedNativeSessions({ strapi, ctx, log, except = null }) {
  if (getCreatedNativeSessions(ctx).length === 0) return;
  try {
    const nativeSessionManager = getNativeSessionManager(strapi);
    if (!nativeSessionManager) return;
    await revokeCreatedNativeSessions({ ctx, nativeSessionManager, log, except });
  } catch (err) {
    log.error('[AUTH-COMPENSATION] Native session revocation failed:', err?.name || 'Error');
  }
}

/**
 * Links Users & Permissions sessions that Strapi created during a request
 * outside the auth routes this plugin intercepts (custom auth routes, the
 * GraphQL auth mutations, other plugins). A session is linked only when the
 * response carries its access token, so the new Magic session row matches
 * the token the client uses. Best effort: a failure is logged and never
 * changes the response, because the route is not owned by this plugin.
 *
 * Sessions whose token does not appear in the response (sent by email,
 * stored server-side, created by a background job) cannot be linked and
 * stay untracked; they show up in the untracked-session summary.
 *
 * @param {{strapi: object, ctx: object, log: object, sessionService: object}} params
 * @returns {Promise<number>} Number of sessions linked.
 * @sideeffect Creates Magic session rows.
 */
async function linkCreatedNativeSessions({ strapi, ctx, log, sessionService }) {
  const created = getCreatedNativeSessions(ctx);
  if (created.length === 0) return 0;
  if (ctx.status < 200 || ctx.status >= 300) return 0;

  let linked = 0;
  try {
    const nativeSessionManager = getNativeSessionManager(strapi);
    if (!nativeSessionManager) return 0;

    const ids = [...new Set(created.map((entry) => entry.sessionId))];
    const existing = await strapi.db.query(SESSION_UID).findMany({
      where: { nativeSessionId: { $in: ids } },
      select: ['nativeSessionId'],
    });
    const alreadyLinked = new Set((existing || []).map((row) => String(row.nativeSessionId)));
    const pending = new Map(
      created
        .filter((entry) => !alreadyLinked.has(entry.sessionId))
        .map((entry) => [entry.sessionId, entry])
    );
    if (pending.size === 0) return 0;

    for (const candidate of findAccessTokenCandidates(ctx.body)) {
      if (pending.size === 0) break;
      let session;
      try {
        session = await resolveNativeAccessSession(nativeSessionManager, candidate);
      } catch {
        continue;
      }
      const entry = pending.get(session.sessionId);
      if (!entry || entry.userId !== session.userId) continue;

      const userDocumentId = await resolveUserDocumentId(strapi, session.userId);
      if (!userDocumentId) continue;

      const headers = ctx.request?.headers || ctx.request?.header || {};
      const createdSidecar = await sessionService.createSession({
        userId: userDocumentId,
        ip: getClientIp(ctx),
        userAgent: headers['user-agent'] || 'unknown',
        token: candidate,
        geoData: ctx.state?.__magicSessionGeoData || null,
        nativeSessionId: session.sessionId,
      });
      if (createdSidecar?.documentId) {
        pending.delete(session.sessionId);
        linked += 1;
      }
    }

    if (linked > 0) {
      log.info(`[CAPTURE] Linked ${linked} session(s) created outside the intercepted auth routes`);
    }
    if (pending.size > 0) {
      log.debug(
        `[CAPTURE] ${pending.size} session(s) created without their token in the response; not tracked`
      );
    }
  } catch (err) {
    log.warn('[CAPTURE] Linking a session created elsewhere failed:', err?.name || 'Error');
  }
  return linked;
}

/**
 * Synchronizes successful refreshes with Magic metadata without taking
 * ownership of Strapi's native token rotation. Legacy mode requires an active
 * Magic sidecar; native mode lets Strapi validate pre-existing sessions even
 * when no sidecar exists, then links the rotated child after success.
 *
 * @param {{strapi: object, log: object, sessionService: object}} deps
 */
function mountRefreshTokenInterceptor({ strapi, log, sessionService }) {
  strapi.server.use(async (ctx, next) => {
    const isRefreshToken = apiPathOf(strapi, ctx) === '/api/auth/refresh' && ctx.method === 'POST';
    if (!isRefreshToken) return next();

    const cookieName = getRefreshCookieName(strapi);
    const oldRefreshToken = getIncomingRefreshToken(ctx, cookieName);
    const nativeMode = usesNativeRefreshSessions(strapi);
    const nativeSessionManager = nativeMode ? getNativeSessionManager(strapi) : null;
    let matchingSession = null;
    let nativeInputValidation = null;

    try {
      if (oldRefreshToken) {
        if (nativeMode) {
          // Validate the origin on the request path, but leave invalid-token
          // decisions and all rotation to Strapi's own refresh controller.
          nativeInputValidation = await nativeSessionManager.validateRefreshToken(oldRefreshToken);
        }

        matchingSession = await strapi.documents(SESSION_UID).findFirst({
          filters: {
            refreshTokenHash: hashToken(oldRefreshToken),
            ...(!nativeMode ? { isActive: true } : {}),
          },
          fields: ['documentId', 'isActive', 'nativeSessionId'],
        });

        if (nativeMode && matchingSession && matchingSession.isActive === false) {
          log.warn('[BLOCKED] Blocked refresh token request for an inactive Magic sidecar');
          ctx.status = 401;
          ctx.body = {
            error: {
              status: 401,
              name: 'UnauthorizedError',
              message: 'Session terminated. Please login again.',
            },
          };
          return;
        }

        if (!nativeMode && !matchingSession) {
          log.warn('[BLOCKED] Blocked refresh token request - no active session');
          ctx.status = 401;
          ctx.body = {
            error: {
              status: 401,
              name: 'UnauthorizedError',
              message: 'Session terminated. Please login again.',
            },
          };
          return;
        }
      }
    } catch (err) {
      failClosedAuthResponse({
        ctx,
        strapi,
        log,
        operation: 'refresh validation failed',
        error: err,
      });
      return;
    }

    await next();

    if (ctx.status >= 200 && ctx.status < 300 && ctx.body && ctx.body.jwt) {
      if (nativeMode) {
        let nativeSession;
        try {
          const newRefreshToken = getOutgoingRefreshToken(ctx, cookieName);
          nativeSession = await resolveNativeRefreshSession({
            strapi,
            nativeSessionManager,
            refreshToken: newRefreshToken,
          });

          if (
            nativeInputValidation?.isValid &&
            String(nativeInputValidation.userId) !== nativeSession.userId
          ) {
            throw new Error('rotated native refresh token changed its owner');
          }

          if (matchingSession) {
            const rotated = await sessionService.rotateSessionTokens({
              sessionId: matchingSession.documentId,
              expectedRefreshToken: oldRefreshToken,
              accessToken: ctx.body.jwt,
              refreshToken: newRefreshToken,
              nativeSessionId: nativeSession.sessionId,
            });
            if (!rotated)
              throw new Error('current sidecar changed before native refresh was linked');
            log.info('[REFRESH] Native session link updated');
          } else {
            const userAgent = ctx.request.headers?.['user-agent'] || 'unknown';
            const createdSidecar = await sessionService.createSession({
              userId: nativeSession.userDocumentId,
              ip: getClientIp(ctx),
              userAgent,
              token: ctx.body.jwt,
              refreshToken: newRefreshToken,
              geoData: ctx.state?.__magicSessionGeoData || null,
              nativeSessionId: nativeSession.sessionId,
            });
            if (!createdSidecar?.documentId) {
              throw new Error('native refresh sidecar creation returned no documentId');
            }
          }
        } catch (err) {
          if (nativeSession) {
            await compensateNativeSession({ nativeSessionManager, nativeSession, log });
          }
          await compensateCreatedNativeSessions({
            strapi,
            ctx,
            log,
            except: nativeSession?.sessionId,
          });
          failClosedAuthResponse({
            ctx,
            strapi,
            log,
            operation: 'native refresh sidecar synchronization failed',
            error: err,
          });
        }
        return;
      }

      try {
        if (!oldRefreshToken || !matchingSession) {
          throw new Error('refresh response issued without a tracked input token');
        }
        const rotated = await sessionService.rotateSessionTokens({
          sessionId: matchingSession.documentId,
          expectedRefreshToken: oldRefreshToken,
          accessToken: ctx.body.jwt,
          refreshToken: getOutgoingRefreshToken(ctx, cookieName),
        });
        if (!rotated) throw new Error('refresh token was already consumed');
        log.info('[REFRESH] Legacy session tokens refreshed');
      } catch (err) {
        failClosedAuthResponse({
          ctx,
          strapi,
          log,
          operation: 'refresh rotation failed',
          error: err,
        });
      }
    }
  });

  log.info('[SUCCESS] Refresh token interceptor middleware mounted');
}

/**
 * Synchronizes a successful Users & Permissions logout with the authenticated
 * user's Magic sidecar. In native mode, Strapi has already revoked the native
 * session before this middleware resumes, so no second native revoke is sent.
 *
 * @param {{strapi: object, log: object, sessionService: object}} deps
 * @returns {void}
 */
function mountLogoutInterceptor({ strapi, log, sessionService }) {
  strapi.server.use(async (ctx, next) => {
    if (apiPathOf(strapi, ctx) !== '/api/auth/logout' || ctx.method !== 'POST') return next();

    const refreshToken = getIncomingRefreshToken(ctx, getRefreshCookieName(strapi));
    const accessToken = extractBearerToken(ctx);
    const nativeMode = usesNativeRefreshSessions(strapi);
    const jwtManagement = strapi.config.get(
      'plugin::users-permissions.jwtManagement',
      'legacy-support'
    );

    await next();

    const isUsersPermissionsLogoutRoute =
      ctx.state?.route?.handler === 'auth.logout' &&
      ctx.state?.route?.info?.pluginName === 'users-permissions';
    const isSuccessful = isUsersPermissionsLogoutRoute && ctx.status >= 200 && ctx.status < 300;
    const isLegacyMissingRoute =
      jwtManagement === 'legacy-support' && ctx.status === 404 && isUsersPermissionsLogoutRoute;
    const authenticatedUser = ctx.state?.user;

    if (!authenticatedUser || (!isSuccessful && !isLegacyMissingRoute)) return;

    try {
      if (nativeMode) {
        const nativeSessionId = ctx.state?.session?.id;
        if (!nativeSessionId)
          throw new Error('authenticated logout has no native session identifier');

        const nativeSessionManager = getNativeSessionManager(strapi);
        const nativeSessionStillActive =
          await nativeSessionManager.isSessionActive(nativeSessionId);
        if (nativeSessionStillActive) {
          throw new Error(
            'Users & Permissions logout returned success while the native session remains active'
          );
        }
        // Strapi has already revoked this native session. The service call
        // below synchronizes its Magic sidecar without issuing another revoke.
      }

      const userDocumentId =
        authenticatedUser.documentId || (await resolveUserDocumentId(strapi, authenticatedUser.id));

      if (!userDocumentId) {
        throw new Error('authenticated logout user has no resolvable documentId');
      }

      await sessionService.terminateAuthenticatedSession({
        userDocumentId,
        refreshToken,
        accessToken,
      });

      ctx.status = 200;
      ctx.body = {
        ok: true,
        message: 'Logged out successfully',
      };
    } catch (err) {
      failClosedAuthResponse({
        ctx,
        strapi,
        log,
        operation: 'logout termination failed',
        error: err,
      });
    }
  });

  log.info('[SUCCESS] Logout interceptor middleware mounted');
}

/**
 * Auto-enables Content-API permissions for authenticated users so plugin
 * endpoints are reachable out-of-the-box. Uses a one-time marker in the plugin
 * store so admins who explicitly revoke permissions don't get them
 * re-enabled on every restart.
 *
 * @param {object} strapi - Strapi instance
 * @param {object} log - Logger instance
 */
async function ensureContentApiPermissions(strapi, log) {
  // Bump this when the list of required actions changes so existing
  // installations pick up the new permissions on next boot. Storing a
  // version (not a boolean) also lets us back out a bad migration by
  // decrementing the stored value manually.
  //
  // The whole check-then-create runs in a cluster-wide critical section, so
  // parallel bootstraps (pm2 workers, replicas) cannot create the same
  // permission twice. Each process re-reads the state after entering it.
  try {
    return await withPluginStoreKey(strapi, 'contentApiPermissionsVersion', (pluginStore) =>
      ensureContentApiPermissionsLocked(strapi, log, pluginStore)
    );
  } catch (err) {
    if (err instanceof LockTimeoutError) {
      log.warn('Content-API permission setup is busy on another instance; will retry');
      return false;
    }
    log.warn('Could not auto-configure permissions:', err?.name || 'Error');
    log.warn(
      'Please manually enable plugin permissions in Settings > Users & Permissions > Roles > Authenticated'
    );
    return false;
  }
}

/**
 * Body of {@link ensureContentApiPermissions}; must run inside its lock.
 *
 * @param {object} strapi
 * @param {object} log
 * @param {object} pluginStore Scoped plugin store
 * @returns {Promise<boolean>} Whether the permissions are configured
 */
async function ensureContentApiPermissionsLocked(strapi, log, pluginStore) {
  const storedVersion = await pluginStore.get({ key: 'contentApiPermissionsVersion' });

  // Legacy rollout (boolean flag pre-v2) — treat as version 1.
  if (storedVersion === undefined || storedVersion === null) {
    const legacyFlag = await pluginStore.get({ key: 'contentApiPermissionsInitialized' });
    if (legacyFlag === true) {
      await pluginStore.set({ key: 'contentApiPermissionsVersion', value: 1 });
    }
  }

  const effectiveVersion = await pluginStore.get({ key: 'contentApiPermissionsVersion' });
  if (effectiveVersion >= CONTENT_API_PERMISSIONS_VERSION) {
    log.debug('Content-API permissions already at current version (skipping auto-setup)');
    return true;
  }

  const ROLE_UID = 'plugin::users-permissions.role';
  const PERMISSION_UID = 'plugin::users-permissions.permission';

  // Document Service replaces the deprecated entityService (Strapi v5).
  // We still need the numeric `id` of the role for the permission's
  // `role` relation because users-permissions Permission stores the
  // foreign key by numeric id, not documentId.
  const roles = await strapi.documents(ROLE_UID).findMany({
    filters: { type: 'authenticated' },
    fields: ['id'],
    limit: 1,
  });

  const authenticatedRole = roles?.[0];

  if (!authenticatedRole) {
    // Normal on the first boot of a new database: Users & Permissions can
    // create its roles after this bootstrap ran. The deferred retry below
    // finishes the setup before the first Session Manager API request.
    log.info(
      'Authenticated role does not exist yet; permission setup runs again on the first Session Manager API request'
    );
    return false;
  }

  const baseActions = [
    'plugin::magic-sessionmanager.session.logout',
    'plugin::magic-sessionmanager.session.logoutAll',
    'plugin::magic-sessionmanager.session.logoutOthers',
    'plugin::magic-sessionmanager.session.getOwnSessions',
    'plugin::magic-sessionmanager.session.getUserSessions',
    'plugin::magic-sessionmanager.session.getCurrentSession',
    'plugin::magic-sessionmanager.session.terminateOwnSession',
  ];
  // Version 3 (4.17) adds the own-data export. An installation already at
  // version 2 gets only this action, so actions an administrator removed
  // from the Authenticated role stay removed.
  const version3Actions = ['plugin::magic-sessionmanager.self-service.exportOwnData'];
  const requiredActions =
    Number(effectiveVersion) === 2 ? version3Actions : [...baseActions, ...version3Actions];

  const existingPermissions = await strapi.documents(PERMISSION_UID).findMany({
    filters: {
      role: authenticatedRole.id,
      action: { $in: requiredActions },
    },
    fields: ['id', 'documentId', 'action'],
    sort: { id: 'asc' },
    limit: requiredActions.length * 10,
  });

  await removeDuplicatePermissions(strapi, log, PERMISSION_UID, existingPermissions);

  const existingActions = existingPermissions.map((p) => p.action);
  const missingActions = requiredActions.filter((action) => !existingActions.includes(action));

  if (missingActions.length === 0) {
    await pluginStore.set({
      key: 'contentApiPermissionsVersion',
      value: CONTENT_API_PERMISSIONS_VERSION,
    });
    log.debug('Content-API permissions already configured');
    return true;
  }

  for (const action of missingActions) {
    await strapi.documents(PERMISSION_UID).create({
      data: { action, role: authenticatedRole.id },
    });
    log.info(`[PERMISSION] Enabled ${action} for authenticated users`);
  }

  await pluginStore.set({
    key: 'contentApiPermissionsVersion',
    value: CONTENT_API_PERMISSIONS_VERSION,
  });
  log.info('[SUCCESS] Content-API permissions configured for authenticated users');
  return true;
}

/**
 * Self-healing for installations where earlier versions created the same
 * Authenticated-role permission several times during a parallel first boot.
 * Keeps the row with the lowest id per action and deletes the others, so
 * revoking the action in the admin UI removes it for real.
 *
 * @param {object} strapi
 * @param {object} log
 * @param {string} permissionUid
 * @param {Array<{id: number, documentId: string, action: string}>} permissions Sorted by id
 * @returns {Promise<number>} Number of removed duplicates
 */
async function removeDuplicatePermissions(strapi, log, permissionUid, permissions) {
  const seen = new Set();
  let removed = 0;
  for (const permission of permissions || []) {
    if (!seen.has(permission.action)) {
      seen.add(permission.action);
      continue;
    }
    if (!permission.documentId) continue;
    try {
      await strapi.documents(permissionUid).delete({ documentId: permission.documentId });
      removed++;
    } catch (err) {
      log.debug('[PERMISSION] Could not remove a duplicate permission:', err?.name || 'Error');
    }
  }
  if (removed > 0) {
    log.warn(`[PERMISSION] Removed ${removed} duplicate Content-API permission row(s)`);
  }
  return removed;
}

/**
 * Retries incomplete Authenticated-role permission setup before a Magic
 * Content API route reaches Strapi's route auth and policies. Failed attempts
 * use a cooldown, and the route's existing authentication remains authoritative.
 *
 * @param {{strapi: object, log: object, initiallyReady?: boolean, retryCooldownMs?: number}} deps
 * @returns {void}
 */
function mountDeferredContentApiPermissionRetry({
  strapi,
  log,
  initiallyReady = false,
  retryCooldownMs = 5000,
}) {
  deferredContentApiPermissionSetup.set(strapi, {
    ready: initiallyReady,
    pending: null,
    retryAfter: 0,
  });

  strapi.server.use(async (ctx, next) => {
    const configuredPrefix = strapi.config.get('api.rest.prefix', '/api') ?? '/api';
    const normalizedApiPrefix = String(configuredPrefix).split('/').filter(Boolean).join('/');
    const routePrefix = `${normalizedApiPrefix ? `/${normalizedApiPrefix}` : ''}/magic-sessionmanager`;
    if (ctx.path !== routePrefix && !ctx.path?.startsWith(`${routePrefix}/`)) {
      return next();
    }

    const state = deferredContentApiPermissionSetup.get(strapi);
    if (!state.ready) {
      if (!state.pending && Date.now() >= state.retryAfter) {
        state.pending = ensureContentApiPermissions(strapi, log);
      }

      if (state.pending) {
        const pendingSetup = state.pending;
        try {
          state.ready = await pendingSetup;
          if (!state.ready) state.retryAfter = Date.now() + retryCooldownMs;
        } catch (err) {
          state.retryAfter = Date.now() + retryCooldownMs;
          log.warn('Deferred Content-API permission setup failed:', err?.name || 'Error');
        } finally {
          if (state.pending === pendingSetup) state.pending = null;
        }
      }
    }

    return next();
  });
}

/**
 * Creates DB indexes for access- and refresh-token session lookups and for the
 * paginated admin list, statistics and export.
 * Safe to call repeatedly and from several processes at once: the work runs
 * in a cluster-wide critical section, PostgreSQL and SQLite use
 * `CREATE INDEX IF NOT EXISTS`, and MySQL keeps the metadata check.
 *
 * @param {object} strapi - Strapi instance
 * @param {object} log - Logger instance
 */
async function ensureSessionLookupIndexes(strapi, log) {
  try {
    await getCoordinator(strapi).withLock('schema:session-indexes', () =>
      createSessionLookupIndexes(strapi, log)
    );
  } catch (err) {
    log.debug(
      '[INDEX] Could not create session lookup indexes (will retry on next startup):',
      err?.name || 'Error'
    );
  }
}

/**
 * Body of {@link ensureSessionLookupIndexes}.
 *
 * @param {object} strapi
 * @param {object} log
 * @returns {Promise<void>}
 */
async function createSessionLookupIndexes(strapi, log) {
  const knex = strapi.db.connection;
  const tableName = 'magic_sessions';
  // Token lookups, plus the paginated admin list, statistics and export:
  // ORDER BY login_time/last_active with an id tie-breaker, and the status
  // filters on is_active + last activity / termination reason.
  const definitions = [
    { columns: ['token_hash', 'is_active'], name: 'idx_magic_sessions_token_hash' },
    { columns: ['refresh_token_hash', 'is_active'], name: 'idx_magic_sessions_refresh_hash' },
    { columns: ['login_time', 'id'], name: 'idx_magic_sessions_login_time' },
    { columns: ['last_active', 'id'], name: 'idx_magic_sessions_last_active' },
    { columns: ['is_active', 'last_active'], name: 'idx_magic_sessions_active_last' },
    { columns: ['is_active', 'login_time'], name: 'idx_magic_sessions_active_login' },
    { columns: ['is_active', 'termination_reason'], name: 'idx_magic_sessions_active_reason' },
    { columns: ['native_session_id'], name: 'idx_magic_sessions_native_id' },
  ];

  if (!(await knex.schema.hasTable(tableName))) return;

  const dialect = strapi.db.dialect.client;
  for (const definition of definitions) {
    if (dialect === 'postgres' || dialect === 'sqlite' || dialect === 'better-sqlite3') {
      const exists =
        dialect === 'postgres'
          ? (
              await knex.raw('SELECT 1 FROM pg_indexes WHERE tablename = ? AND indexname = ?', [
                tableName,
                definition.name,
              ])
            ).rows.length > 0
          : (
              await knex.raw("SELECT name FROM sqlite_master WHERE type='index' AND name = ?", [
                definition.name,
              ])
            ).length > 0;
      if (exists) {
        log.debug(`[INDEX] ${definition.name} already exists`);
        continue;
      }
      const placeholders = definition.columns.map(() => '??').join(', ');
      await knex.raw(`CREATE INDEX IF NOT EXISTS ?? ON ?? (${placeholders})`, [
        definition.name,
        tableName,
        ...definition.columns,
      ]);
      log.info(`[INDEX] Created ${definition.name}`);
      continue;
    }

    let hasIndex = false;
    if (dialect === 'mysql' || dialect === 'mysql2') {
      const result = await knex.raw('SHOW INDEX FROM ?? WHERE Key_name = ?', [
        tableName,
        definition.name,
      ]);
      hasIndex = result[0].length > 0;
    }

    if (hasIndex) {
      log.debug(`[INDEX] ${definition.name} already exists`);
      continue;
    }

    await knex.schema.alterTable(tableName, (table) => {
      table.index(definition.columns, definition.name);
    });

    log.info(`[INDEX] Created ${definition.name}`);
  }
}

/**
 * Error counter for the fail-open safety net. Resets after a short quiet period
 * and disables fail-open mode entirely once too many consecutive errors occur
 * to prevent flooding-based security bypass.
 *
 * The budget is per process on purpose: it only matters while the database
 * (the shared store) is failing, so it cannot be shared through it. With N
 * processes the cluster fails open for at most N x MAX_CONSECUTIVE_ERRORS
 * requests per minute in relaxed mode. Strict mode never fails open.
 */
const sessionCheckErrors = { count: 0, lastReset: Date.now() };
const MAX_CONSECUTIVE_ERRORS = 10;
const ERROR_RESET_INTERVAL = 60 * 1000;

/**
 * Tracks a session check error and returns whether we should still fail-open.
 * @returns {boolean} true to allow the request, false to block
 */
function shouldFailOpen() {
  const now = Date.now();

  if (now - sessionCheckErrors.lastReset > ERROR_RESET_INTERVAL) {
    sessionCheckErrors.count = 0;
    sessionCheckErrors.lastReset = now;
  }

  sessionCheckErrors.count++;

  if (sessionCheckErrors.count > MAX_CONSECUTIVE_ERRORS) {
    return false;
  }

  return true;
}

/** Resets the fail-open counter after a successful session check. */
function resetErrorCounter() {
  sessionCheckErrors.count = 0;
}

/**
 * Returns true if a session has exceeded its maximum age.
 * @param {object} session
 * @param {number} maxAgeDays
 * @returns {boolean}
 */
function isSessionExpired(session, maxAgeDays = 30) {
  if (!session.loginTime) return false;
  const loginTime = new Date(session.loginTime).getTime();
  const maxAgeMs = maxAgeDays * 24 * 60 * 60 * 1000;
  return Date.now() - loginTime > maxAgeMs;
}

/** Marks errors thrown by the session-aware verify wrapper for a rejected token. */
const TOKEN_REJECTED = Symbol('magic-sessionmanager.tokenRejected');

/**
 * Builds the error the session-aware verify wrapper throws for a rejected token.
 *
 * Users & Permissions treats a falsy `verify()` result as "no token" and falls
 * back to the Public role (`strategies/users-permissions.js` `authenticate`:
 * `if (token) { … }` else public permissions), so a revoked token would be
 * served as an anonymous request: 403 on protected routes and 200 on routes the
 * Public role allows. A thrown error takes the same path as a bad signature in
 * the original `verify()`: the strategy answers `{ authenticated: false }` and
 * Strapi's content API auth responds 401 "Missing or invalid credentials".
 * The `UnauthorizedError` class also gives a direct caller that lets it
 * propagate a 401 from Strapi's errors middleware. The message carries no
 * reason or identifier; the reason travels through the rejection cache.
 *
 * @returns {Error} An `UnauthorizedError` tagged as a session rejection.
 */
function rejectedTokenError() {
  const error = new utilsErrors.UnauthorizedError('Invalid token.');
  error[TOKEN_REJECTED] = true;
  return error;
}

/**
 * Tells whether an error is a deliberate token rejection from the wrapper.
 *
 * @param {unknown} err
 * @returns {boolean}
 */
function isTokenRejection(err) {
  return Boolean(err && typeof err === 'object' && err[TOKEN_REJECTED] === true);
}

/**
 * Saves that a session ended by inactivity or maximum age. The caller has
 * already decided to reject the token, so a failed write is logged and never
 * thrown: in relaxed mode it would otherwise reach the fail-open path, which
 * accepts the token. The next request with the token repeats the check.
 *
 * Conditional: only an active row is relabelled, so a concurrent
 * manual/blocked termination on another instance keeps its reason.
 *
 * @param {object} strapi
 * @param {string} documentId Session documentId.
 * @param {'idle'|'expired'} reason
 * @returns {Promise<void>}
 * @sideeffect Marks the session row inactive with the given reason.
 */
async function saveSessionEnd(strapi, documentId, reason) {
  try {
    await strapi.db.query(SESSION_UID).updateMany({
      where: { documentId, isActive: true },
      data: {
        isActive: false,
        terminatedManually: false,
        terminationReason: reason,
        logoutTime: new Date(),
      },
    });
  } catch (err) {
    strapi.log.error(
      '[magic-sessionmanager] [JWT] Could not save the session end; the token is still rejected:',
      err?.name || 'Error'
    );
  }
}

/**
 * Wraps the users-permissions JWT verify function with session-awareness.
 *
 * After the Users & Permissions verifier succeeds, native refresh mode checks
 * that the embedded Strapi session is still active. The wrapper then applies
 * persistent revocation, user-state, and Magic sidecar policies. Strict mode
 * rejects unresolved users and missing sidecars outside the legacy issuance
 * grace; relaxed mode preserves its configured no-sidecar behavior. A
 * persistent revocation record always blocks.
 *
 * Every rejection throws {@link rejectedTokenError} instead of returning a
 * falsy value, so a presented but rejected token answers 401 and is never
 * downgraded to the Public role. Requests without an Authorization header do
 * not reach `verify()` and keep the Public role.
 *
 * This wrapper is idempotent: it can be called multiple times in hot-reload
 * scenarios without double-wrapping the verify function.
 *
 * @param {object} strapi
 * @returns {Promise<void>}
 * @sideeffect Replaces `strapi.plugin('users-permissions').service('jwt').verify`;
 *   the wrapped verify throws `UnauthorizedError` for a rejected session and
 *   records the reason for the `session-rejection-headers` middleware.
 */
async function registerSessionAwareAuthStrategy(strapi) {
  try {
    const usersPermissionsPlugin = strapi.plugin('users-permissions');

    // These two conditions are both FATAL for the plugin's purpose: without a
    // wrappable JWT verify, we cannot enforce server-side session revocation.
    // We still return instead of throwing so the rest of the plugin (admin
    // UI, settings) keeps working, but we log at ERROR so ops notices.
    if (!usersPermissionsPlugin) {
      strapi.log.error(
        '[magic-sessionmanager] [AUTH] users-permissions plugin not found — ' +
          'session revocation will NOT be enforced. Install @strapi/plugin-users-permissions.'
      );
      return;
    }

    const jwtService = usersPermissionsPlugin.service('jwt');

    if (!jwtService || !jwtService.verify) {
      strapi.log.error(
        '[magic-sessionmanager] [AUTH] users-permissions JWT service has no .verify method — ' +
          'API surface changed. Session revocation will NOT be enforced until the plugin is updated.'
      );
      return;
    }

    if (jwtService[JWT_WRAPPED_FLAG] === true) {
      strapi.log.debug('[magic-sessionmanager] [AUTH] JWT verify already wrapped, skipping');
      return;
    }

    const originalVerify = jwtService.verify.bind(jwtService);

    strapi.log.info('[magic-sessionmanager] [AUTH] Wrapping JWT verify function...');

    jwtService.verify = async function magicSessionAwareVerify(token) {
      const decoded = await originalVerify(token);

      if (!decoded) return decoded;

      const tokenHashValue = hashToken(token);
      const nativeMode = usesNativeRefreshSessions(strapi);
      if (nativeMode) {
        if (typeof decoded.sessionId !== 'string' || decoded.sessionId.length === 0) {
          setSessionRejectionReason(tokenHashValue, 'manual');
          strapi.log.info(
            '[magic-sessionmanager] [JWT-REJECTED] Native access token has no session identifier'
          );
          throw rejectedTokenError();
        }

        let nativeSessionActive;
        try {
          const nativeSessionManager = getNativeSessionManager(strapi);
          nativeSessionActive = await nativeSessionManager.isSessionActive(decoded.sessionId);
        } catch (err) {
          setSessionRejectionReason(tokenHashValue, 'manual');
          strapi.log.error(
            '[magic-sessionmanager] [JWT] Native session validation failed closed:',
            err?.name || 'Error'
          );
          throw rejectedTokenError();
        }
        if (!nativeSessionActive) {
          setSessionRejectionReason(tokenHashValue, 'manual');
          strapi.log.info(
            '[magic-sessionmanager] [JWT-REJECTED] Native session is missing or revoked'
          );
          throw rejectedTokenError();
        }
      }

      if (!decoded.id) return decoded;

      let revocation;
      try {
        revocation = await strapi.documents(REVOCATION_UID).findFirst({
          filters: { tokenHash: tokenHashValue },
          fields: ['documentId', 'expiresAt'],
        });
      } catch (err) {
        // A missing or unreadable deny-list must never turn a deleted session
        // back into an accepted JWT, including when enforcement is relaxed.
        strapi.log.error(
          '[magic-sessionmanager] [JWT] Revocation lookup failed; rejecting token:',
          err?.name || 'Error'
        );
        throw rejectedTokenError();
      }

      if (revocation) {
        const expiry = revocation.expiresAt ? new Date(revocation.expiresAt).getTime() : null;
        if (expiry === null || !Number.isFinite(expiry) || expiry > Date.now()) {
          setSessionRejectionReason(tokenHashValue, 'manual');
          strapi.log.info('[magic-sessionmanager] [JWT-REJECTED] Token hash is revoked');
          throw rejectedTokenError();
        }
      }

      let settings;
      try {
        settings = await getPluginSettings(strapi);
      } catch {
        settings = strapi.config.get('plugin::magic-sessionmanager') || {};
      }

      const strictMode = settings.strictSessionEnforcement === true;
      const maxSessionAgeDays = settings.maxSessionAgeDays || 30;
      // Grace period: the login interceptor writes the Session record AFTER
      // ctx.body has already left the server. A client that fires its next
      // authenticated request within a few hundred ms may beat the write.
      // Without this window, strictSessionEnforcement would reject the JWT
      // as "no matching session" even though a session is being created.
      // Configurable; defaults to 5s which comfortably covers DB commit +
      // network RTT on most stacks.
      const gracePeriodMs = nativeMode ? 0 : getSessionCreationGraceMs(settings);

      try {
        const userDocId = await resolveUserDocumentId(strapi, decoded.id);

        if (!userDocId) {
          if (strictMode) {
            strapi.log.warn(
              '[magic-sessionmanager] [JWT] User documentId could not be resolved; rejecting in strict mode'
            );
            throw rejectedTokenError();
          }
          strapi.log.debug('[magic-sessionmanager] [JWT] No documentId found in relaxed mode');
          return decoded;
        }

        // Role rules with their own inactivity timeout need the user's role.
        const needsRole = hasRoleOverride(settings, 'inactivityTimeout');
        let userRecord;
        try {
          userRecord = await strapi.documents('plugin::users-permissions.user').findOne({
            documentId: userDocId,
            fields: ['documentId', 'blocked'],
            ...(needsRole ? { populate: { role: { fields: ['documentId'] } } } : {}),
          });
        } catch (err) {
          if (strictMode) {
            strapi.log.error(
              '[magic-sessionmanager] [JWT] User lookup failed in strict mode; rejecting token:',
              err?.name || 'Error'
            );
            throw rejectedTokenError();
          }
          strapi.log.debug(
            '[magic-sessionmanager] [JWT] User lookup failed in relaxed mode:',
            err?.name || 'Error'
          );
        }

        if (!userRecord && strictMode) {
          strapi.log.warn(
            '[magic-sessionmanager] [JWT] User record could not be resolved; rejecting in strict mode'
          );
          throw rejectedTokenError();
        }

        if (userRecord?.blocked === true) {
          strapi.log.info('[magic-sessionmanager] [JWT-BLOCKED] User is blocked');
          setSessionRejectionReason(tokenHashValue, 'blocked');
          throw rejectedTokenError();
        }

        const thisSession = await strapi.documents(SESSION_UID).findFirst({
          filters: {
            user: { documentId: userDocId },
            tokenHash: tokenHashValue,
            ...(nativeMode ? { nativeSessionId: decoded.sessionId } : {}),
          },
          fields: [
            'documentId',
            'isActive',
            'terminatedManually',
            'terminationReason',
            'lastActive',
            'loginTime',
            ...(nativeMode ? ['nativeSessionId'] : []),
          ],
        });

        if (thisSession) {
          // Preserve an existing terminal reason. A manually terminated
          // session must not later be relabelled as expired merely because it
          // also crossed the maximum-age threshold.
          if (thisSession.isActive === false) {
            const reason =
              thisSession.terminationReason ||
              (thisSession.terminatedManually === true ? 'manual' : null);

            if (reason) {
              strapi.log.info(
                `[magic-sessionmanager] [JWT-REJECTED] Session inactive (reason: ${reason})`
              );
              setSessionRejectionReason(tokenHashValue, reason);
              throw rejectedTokenError();
            }
          }

          if (isSessionExpired(thisSession, maxSessionAgeDays)) {
            strapi.log.info(
              `[magic-sessionmanager] [JWT-EXPIRED] Session exceeded max age of ${maxSessionAgeDays} days`
            );
            setSessionRejectionReason(tokenHashValue, 'expired');
            await saveSessionEnd(strapi, thisSession.documentId, 'expired');
            throw rejectedTokenError();
          }

          const inactivityTimeout = inactivityTimeoutFor(
            settings,
            userRecord?.role?.documentId || null
          );
          const lastActiveMs = thisSession.lastActive
            ? new Date(thisSession.lastActive).getTime()
            : thisSession.loginTime
              ? new Date(thisSession.loginTime).getTime()
              : 0;
          const idleFor = Date.now() - lastActiveMs;

          if (idleFor > inactivityTimeout) {
            strapi.log.info(
              `[magic-sessionmanager] [JWT-IDLE] Session too idle to reactivate (${Math.round(idleFor / 1000)}s > ${inactivityTimeout / 1000}s)`
            );
            setSessionRejectionReason(tokenHashValue, 'idle');
            await saveSessionEnd(strapi, thisSession.documentId, 'idle');
            throw rejectedTokenError();
          }

          if (thisSession.isActive) {
            resetErrorCounter();
            return decoded;
          }

          // An inactive legacy row without a reason may be reactivated only
          // while it is still inside the inactivity window. The update is a
          // compare-and-set: if another instance terminated the session
          // after our read (manual, blocked, logout), no row matches and the
          // token is rejected instead of reviving the session.
          const reactivated = await strapi.db.query(SESSION_UID).updateMany({
            where: {
              documentId: thisSession.documentId,
              isActive: false,
              terminationReason: { $null: true },
              $or: [{ terminatedManually: false }, { terminatedManually: { $null: true } }],
            },
            data: { isActive: true, lastActive: new Date() },
          });
          if (Number(reactivated?.count) !== 1) {
            strapi.log.info(
              '[magic-sessionmanager] [JWT-REJECTED] Session was terminated concurrently'
            );
            setSessionRejectionReason(tokenHashValue, 'manual');
            throw rejectedTokenError();
          }
          strapi.log.info('[magic-sessionmanager] [JWT-REACTIVATED] Session reactivated');
          resetErrorCounter();
          return decoded;
        }

        // JWT has no matching session record. Before blocking, honor the
        // grace period: if the JWT was issued within the last `gracePeriodMs`
        // the login interceptor's DB write may simply not be visible yet.
        // `iat` is seconds-since-epoch per RFC 7519.
        if (gracePeriodMs > 0 && typeof decoded.iat === 'number') {
          const issuedMs = decoded.iat * 1000;
          const ageMs = Date.now() - issuedMs;
          if (ageMs >= 0 && ageMs < gracePeriodMs) {
            strapi.log.debug(
              `[magic-sessionmanager] [JWT-GRACE] New JWT (age ${ageMs}ms) inside grace window — allowing`
            );
            resetErrorCounter();
            return decoded;
          }
        }

        if (strictMode) {
          strapi.log.info(
            '[magic-sessionmanager] [JWT-BLOCKED] No session matches this token (strictMode)'
          );
          throw rejectedTokenError();
        }

        strapi.log.warn(
          '[magic-sessionmanager] [JWT-WARN] No session matches this token (non-strict: allowing)'
        );
        resetErrorCounter();
        return decoded;
      } catch (err) {
        // A deliberate rejection from inside the block (blocked, revoked,
        // idle, expired, strict no-sidecar) is final. It must never reach the
        // relaxed fail-open path below, which would accept the token.
        if (isTokenRejection(err)) throw err;
        if (strictMode) {
          strapi.log.error(
            '[magic-sessionmanager] [JWT] Session check failed in strict mode; rejecting token:',
            err?.name || 'Error'
          );
          throw rejectedTokenError();
        }
        if (shouldFailOpen()) {
          strapi.log.warn(
            '[magic-sessionmanager] [JWT] Session check error (allowing):',
            err?.name || 'Error'
          );
          return decoded;
        }
        strapi.log.error(
          '[magic-sessionmanager] [JWT] Too many consecutive errors, blocking request:',
          err?.name || 'Error'
        );
        throw rejectedTokenError();
      }
    };

    jwtService.verify[JWT_WRAPPED_FLAG] = true;
    jwtService[JWT_WRAPPED_FLAG] = true;

    strapi.log.info(
      '[magic-sessionmanager] [AUTH] [SUCCESS] JWT verify wrapped with session validation'
    );
  } catch (err) {
    strapi.log.warn(
      '[magic-sessionmanager] [AUTH] Could not wrap JWT verify:',
      err?.name || 'Error'
    );
    strapi.log.warn(
      '[magic-sessionmanager] [AUTH] Session validation will only work via middleware (plugin endpoints)'
    );
  }
}

module.exports.__private = {
  warnShortEncryptionKey,
  createAuthControllerHandlers,
  registerSessionAwareAuthStrategy,
  mountFailedLoginLockout,
  ensureSessionLookupIndexes,
  mountPreLoginGeoGuard,
  mountLoginInterceptor,
  mountRefreshTokenInterceptor,
  mountLogoutInterceptor,
  mountLogoutRoute,
  ensureContentApiPermissions,
  mountDeferredContentApiPermissionRetry,
};
