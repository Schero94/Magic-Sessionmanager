'use strict';

// In-process events (4.24, `enableInAppEvents`): the selected security events
// go out on Strapi's own event hub as `magic-sessionmanager.<event>` with the
// signed webhook's body shape. Real webhooks service, real sign-in signals
// and the event hub implementation of the installed @strapi/core; the store
// and the session lookup are in-memory fakes. Nothing leaves the process.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');

process.env.SESSION_ENCRYPTION_KEY =
  process.env.SESSION_ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');

const createWebhooks = require('../server/src/services/webhooks');
const { invalidateSettingsCache } = require('../server/src/utils/settings-loader');
const { deviceKeyOf, runSignInSignals } = require('../server/src/utils/sign-in-signals');
const {
  DETECTION_DEFAULTS,
  PROTECTED_DETECTION_KEYS,
  validateDetectionSettings,
} = require('../server/src/utils/detection-settings');
const { PROTECTED_SETTINGS_KEYS } = require('../server/src/utils/settings-access');
const { SECURITY_EVENTS } = require('../server/src/utils/security-log-model');

// @strapi/core does not export its event hub; load the installed file so the
// tests run against the real emit/on semantics (listeners are awaited in
// order and a rejection ends the emit).
const createEventHub = require(
  path.join(
    path.dirname(require.resolve('@strapi/core/package.json')),
    'dist/services/event-hub.js'
  )
);

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15';

/**
 * A Strapi stand-in with the plugin store, the event hub and the services
 * the sign-in signals use.
 *
 * @param {Record<string, unknown>} stored Stored plugin settings.
 * @param {{previous?: object[]}} [options] Earlier sessions of the user.
 */
function fakeStrapi(stored, { previous = [] } = {}) {
  const warnings = [];
  const services = {};
  const strapi = {
    eventHub: createEventHub(),
    config: { get: () => undefined },
    log: {
      warn: (message) => warnings.push(String(message)),
      error: (message) => warnings.push(String(message)),
      info: () => {},
      debug: () => {},
    },
    store: () => ({ get: async () => stored }),
    documents: () => ({ findMany: async () => previous }),
    plugin: () => ({ service: (name) => services[name] }),
  };
  services.webhooks = createWebhooks({ strapi });
  services.notifications = {
    sendSignInSignalEmail: async () => {
      throw new Error('no email expected');
    },
    sendWebhook: async () => {
      throw new Error('no chat webhook expected');
    },
  };
  return { strapi, warnings, webhooks: services.webhooks };
}

/**
 * Waits until `check` is true (or fails after the timeout).
 *
 * @param {() => boolean} check Condition.
 * @param {number} [timeoutMs] Time budget.
 */
async function until(check, timeoutMs = 2000) {
  const end = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

/** Lets queued jobs and their microtasks run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

test.beforeEach(() => invalidateSettingsCache());
test.afterEach(() => invalidateSettingsCache());

test('in-process events: off by default, a protected boolean setting', () => {
  assert.equal(DETECTION_DEFAULTS.enableInAppEvents, false);
  assert.ok(PROTECTED_DETECTION_KEYS.includes('enableInAppEvents'));
  assert.ok(
    PROTECTED_SETTINGS_KEYS.includes('enableInAppEvents'),
    'changing it needs Change protected settings, like the signed webhook'
  );
  assert.deepEqual(validateDetectionSettings({ enableInAppEvents: true }).values, {
    enableInAppEvents: true,
  });
  assert.equal(validateDetectionSettings({ enableInAppEvents: 'yes' }).errors.length, 1);
});

test('in-process events: every security-log webhook event is emitted with the signed webhook body', async () => {
  const { strapi, webhooks } = fakeStrapi({
    enableInAppEvents: true,
    webhookEvents: ['login.new_device', 'lockout', 'user.not_me'],
    securityLogStoreIp: true,
    securityLogAnonymizeIp: true,
  });
  assert.deepEqual(
    [...webhooks.IN_APP_EVENTS].sort(),
    [...new Set(Object.values(webhooks.EVENT_OF_SECURITY_EVENT))].sort()
  );
  const received = [];
  strapi.eventHub.on('magic-sessionmanager.login.new_device', async (payload) => {
    received.push(payload);
  });

  webhooks.emitSecurityEvent({
    event: SECURITY_EVENTS.USER_NEW_DEVICE,
    actorType: 'user',
    actorId: 'user-doc-1',
    targetId: 'user-doc-1',
    ip: '203.0.113.77',
    userAgent: UA,
    meta: { browser: 'Safari', os: 'macOS' },
  });
  await until(() => received.length === 1);

  const [payload] = received;
  assert.deepEqual(Object.keys(payload).sort(), ['createdAt', 'data', 'event', 'id']);
  assert.equal(payload.event, 'login.new_device');
  assert.match(payload.id, /^[0-9a-f-]{36}$/);
  assert.ok(!Number.isNaN(Date.parse(payload.createdAt)));
  assert.deepEqual(payload.data.user, { documentId: 'user-doc-1' });
  assert.equal(payload.data.ip, '203.0.113.0', 'IP follows the security log anonymisation');
  assert.equal(payload.data.userAgent, UA);
  assert.deepEqual(payload.data.details, { browser: 'Safari', os: 'macOS' });
});

test('in-process events: not emitted when the setting is off or the event is not selected', async () => {
  const off = fakeStrapi({ webhookEvents: ['login.new_device', 'lockout'] });
  const offSeen = [];
  off.strapi.eventHub.subscribe(async (name) => offSeen.push(name));
  off.webhooks.emitSecurityEvent({
    event: SECURITY_EVENTS.USER_NEW_DEVICE,
    actorType: 'user',
    targetId: 'user-doc-1',
  });
  await settle();
  assert.deepEqual(offSeen, [], 'setting off: nothing on the event hub');

  invalidateSettingsCache();
  const unselected = fakeStrapi({ enableInAppEvents: true, webhookEvents: ['lockout'] });
  const seen = [];
  unselected.strapi.eventHub.subscribe(async (name) => seen.push(name));
  unselected.webhooks.emitSecurityEvent({
    event: SECURITY_EVENTS.USER_NEW_DEVICE,
    actorType: 'user',
    targetId: 'user-doc-1',
  });
  // Login-alert events have no security log event and stay webhook-only.
  unselected.webhooks.emit('login.success', { userId: 'user-doc-1' }, { chat: false });
  await settle();
  assert.deepEqual(seen, [], 'event not selected: nothing on the event hub');
});

test('in-process events: a listener that throws breaks neither the caller nor later events', async () => {
  const { strapi, webhooks, warnings } = fakeStrapi({
    enableInAppEvents: true,
    webhookEvents: ['login.new_device', 'lockout'],
  });
  strapi.eventHub.on('magic-sessionmanager.login.new_device', () => {
    throw new Error('listener secret detail');
  });
  const lockouts = [];
  strapi.eventHub.on('magic-sessionmanager.lockout', async (payload) => lockouts.push(payload));

  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    assert.doesNotThrow(() =>
      webhooks.emitSecurityEvent({
        event: SECURITY_EVENTS.USER_NEW_DEVICE,
        actorType: 'user',
        targetId: 'user-doc-1',
      })
    );
    await until(() =>
      warnings.some((line) => line.includes('magic-sessionmanager.login.new_device'))
    );
    webhooks.emitSecurityEvent({
      event: SECURITY_EVENTS.USER_LOCKOUT,
      actorType: 'system',
      targetId: 'user-doc-1',
    });
    await until(() => lockouts.length === 1);
    await settle();
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
  assert.deepEqual(unhandled, []);
  assert.ok(
    warnings.every((line) => !line.includes('listener secret detail')),
    'the listener error message is not logged'
  );
});

test('in-process events: a listener cannot change the data other targets get', async () => {
  const { strapi, webhooks } = fakeStrapi({
    enableInAppEvents: true,
    webhookEvents: ['lockout'],
  });
  const seen = [];
  strapi.eventHub.on('magic-sessionmanager.lockout', (payload) => {
    payload.data.details.mutated = true;
  });
  strapi.eventHub.on('magic-sessionmanager.lockout', (payload) => seen.push(payload));
  const meta = { scope: 'ip' };
  webhooks.emitSecurityEvent({ event: SECURITY_EVENTS.USER_LOCKOUT, actorType: 'system', meta });
  await until(() => seen.length === 1);
  assert.deepEqual(meta, { scope: 'ip' }, 'the caller input is untouched');
});

test('new-device detection runs with only in-process events on and reaches the event hub', async () => {
  const stored = { enableInAppEvents: true };
  const known = deviceKeyOf(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'
  );
  const { strapi, webhooks } = fakeStrapi(stored, {
    previous: [
      { documentId: 'old-session', loginTime: new Date().toISOString(), deviceKey: known },
    ],
  });
  const received = [];
  strapi.eventHub.on('magic-sessionmanager.login.new_device', (payload) => received.push(payload));
  const recorded = [];

  const outcome = await runSignInSignals({
    strapi,
    settings: stored,
    user: { id: 1, documentId: 'user-doc-1' },
    userDocumentId: 'user-doc-1',
    session: { documentId: 'new-session' },
    geoData: null,
    deviceKey: deviceKeyOf(UA),
    userAgent: UA,
    ip: '203.0.113.9',
    record: (input) => {
      recorded.push(input.event);
      webhooks.emitSecurityEvent(input);
    },
  });

  assert.equal(outcome.newDevice, true, 'no email alert and no webhook, yet detection ran');
  assert.deepEqual(recorded, [SECURITY_EVENTS.USER_NEW_DEVICE]);
  await until(() => received.length === 1);
  assert.equal(received[0].event, 'login.new_device');
  assert.deepEqual(received[0].data.user, { documentId: 'user-doc-1' });

  const off = await runSignInSignals({
    strapi,
    settings: {},
    user: { id: 1, documentId: 'user-doc-1' },
    userDocumentId: 'user-doc-1',
    session: { documentId: 'new-session' },
    geoData: null,
    deviceKey: deviceKeyOf(UA),
    userAgent: UA,
    ip: '203.0.113.9',
    record: () => assert.fail('no detection without a target'),
  });
  assert.equal(off.newDevice, false);
});
