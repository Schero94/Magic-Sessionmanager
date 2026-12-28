'use strict';

/**
 * `riskLookup`: the host's own source of VPN and Tor data (issue #77). Off by
 * default; a failure or a missing flag means "no risk data", never "clean".
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { buildMmdb } = require('./helpers/mmdb-writer');
const config = require('../server/src/config');
const createGeolocationService = require('../server/src/services/geolocation');
const { evaluateGeoFirewall } = require('../server/src/utils/geo-firewall');
const { evaluateLoginRisk } = require('../server/src/utils/risk-data');
const {
  getRiskDataStatus,
  lookupRiskData,
  resetRiskReaders,
} = require('../server/src/utils/risk-databases');
const {
  RISK_LOOKUP_CACHE_MAX,
  RISK_LOOKUP_FAILURE_TTL_MS,
  RISK_LOOKUP_SUCCESS_TTL_MS,
  lookupCustomRisk,
  normalizeRiskAnswer,
} = require('../server/src/utils/risk-lookup');

const IP = '25.0.1.10';
const REJECT = { blockSuspiciousSessions: true, geoLookupFailureMode: 'allow' };

/** Environment whose risk databases do not exist, or are the given files. */
function environment(t, files = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'msm-risk-lookup-'));
  t.after(() => {
    resetRiskReaders();
    fs.rmSync(directory, { recursive: true, force: true });
  });
  const place = (name, content) => {
    const file = path.join(directory, name);
    if (content) fs.writeFileSync(file, content);
    return file;
  };
  return {
    MAGIC_SESSIONMANAGER_ANONYMOUS_IP_DATABASE: place('anonymous.mmdb', files.anonymous),
    MAGIC_SESSIONMANAGER_ASN_DATABASE: place('asn.mmdb', files.asn),
  };
}

test('config: off by default, only a function is accepted', () => {
  assert.equal(config.default.riskLookup, null);
  assert.doesNotThrow(() => config.validator({ riskLookup: null }));
  assert.doesNotThrow(() => config.validator({ riskLookup: async () => null }));
  assert.throws(
    () => config.validator({ riskLookup: 'https://risk.example.com' }),
    /riskLookup must be a function/
  );
});

test('an answer needs boolean isVpn and isTor; anything else is unusable', () => {
  assert.equal(normalizeRiskAnswer({ isVpn: true, isTor: false }).isVpn, true);
  assert.equal(normalizeRiskAnswer({ isVpn: false, isTor: false }).isAnonymous, false);
  for (const answer of [
    null,
    undefined,
    'vpn',
    {},
    { isVpn: true },
    { isTor: false },
    { isVpn: 'false', isTor: false },
    { isVpn: 0, isTor: 0 },
  ]) {
    assert.equal(normalizeRiskAnswer(answer), null, JSON.stringify(answer));
  }
});

test('VPN and Tor answers are refused by "Reject suspicious sign-ins"; a clean one is not', async (t) => {
  const env = environment(t);
  const cases = [
    [{ isVpn: true, isTor: false }, 'vpn_detected', true],
    [{ isVpn: false, isTor: true }, 'tor_exit_node', true],
    [{ isVpn: false, isTor: false, isProxy: true }, 'proxy_detected', true],
    [{ isVpn: false, isTor: false }, null, false],
  ];
  for (const [answer, reason, suspicious] of cases) {
    const risk = await lookupRiskData(IP, env, { riskLookup: async () => answer });
    assert.equal(risk.riskSource, 'custom');
    assert.equal(typeof risk.securityScore, 'number');
    const verdict = evaluateGeoFirewall(REJECT, { _status: 'ok', ...risk });
    assert.equal(verdict.reason, reason);
    assert.equal(evaluateLoginRisk({}, risk).isSuspicious, suspicious);
  }
});

test('error, missing flag and timeout give no risk data and refuse nothing', async (t) => {
  const env = environment(t);
  const failing = {
    Error: async () => {
      throw new Error(`secret-key for ${IP}`);
    },
    InvalidAnswer: async () => ({ isVpn: false }),
  };
  for (const [expected, riskLookup] of Object.entries(failing)) {
    const names = [];
    const risk = await lookupRiskData(IP, env, {
      riskLookup,
      onRiskLookupError: (name) => names.push(name),
    });
    assert.deepEqual(names, [expected]);
    assert.equal(risk.riskSource, null);
    assert.equal(risk.securityScore, null);
    assert.equal(risk._riskStatus, 'error');
    assert.equal(evaluateGeoFirewall(REJECT, { _status: 'ok', ...risk }).blocked, false);
  }

  let aborted = false;
  const result = await lookupCustomRisk(
    ({ signal }) =>
      new Promise(() => {
        signal.addEventListener('abort', () => {
          aborted = true;
        });
      }),
    IP,
    { timeoutMs: 20 }
  );
  assert.deepEqual(result, { status: 'error', name: 'TimeoutError' });
  assert.equal(aborted, true);
});

test('order: Anonymous IP first and without a call, then riskLookup, then the ASN heuristic', async (t) => {
  const asn = buildMmdb({
    databaseType: 'GeoLite2-ASN',
    records: [{ network: '25.0.1.0/24', data: { autonomous_system_number: 24940 } }],
  });
  const anonymous = buildMmdb({
    databaseType: 'GeoIP2-Anonymous-IP',
    records: [{ network: '25.0.1.0/24', data: { is_anonymous: true, is_anonymous_vpn: true } }],
  });
  let calls = 0;
  const riskLookup = async () => {
    calls += 1;
    return { isVpn: false, isTor: true };
  };

  const both = environment(t, { anonymous, asn });
  assert.equal((await lookupRiskData(IP, both, { riskLookup })).riskSource, 'anonymous-ip');
  assert.equal(calls, 0);
  assert.equal((await getRiskDataStatus(both, { riskLookup })).source, 'anonymous-ip');

  const onlyAsn = environment(t, { asn });
  assert.equal((await lookupRiskData(IP, onlyAsn, { riskLookup })).riskSource, 'custom');
  assert.equal(calls, 1);
  const status = await getRiskDataStatus(onlyAsn, { riskLookup });
  assert.equal(status.source, 'custom');
  assert.deepEqual(status.custom, { configured: true });
  assert.deepEqual((await getRiskDataStatus(onlyAsn)).custom, { configured: false });

  const failed = await lookupRiskData(IP, onlyAsn, { riskLookup: async () => null });
  assert.equal(failed.riskSource, 'asn-heuristic');
  assert.equal(failed.isHosting, true);
});

test('answers are shared, reused for an hour, retried after a minute, and bounded', async () => {
  let clock = 0;
  const now = () => clock;
  let calls = 0;
  let answer = { isVpn: true, isTor: false };
  const riskLookup = async () => {
    calls += 1;
    return answer;
  };
  const ask = (ip = IP) => lookupCustomRisk(riskLookup, ip, { now });

  await Promise.all([ask(), ask(), ask()]);
  assert.equal(calls, 1);
  clock = RISK_LOOKUP_SUCCESS_TTL_MS - 1;
  await ask();
  assert.equal(calls, 1);
  clock = RISK_LOOKUP_SUCCESS_TTL_MS;
  answer = null;
  assert.equal((await ask()).status, 'error');
  assert.equal((await ask()).status, 'error');
  assert.equal(calls, 2);
  clock += RISK_LOOKUP_FAILURE_TTL_MS;
  answer = { isVpn: false, isTor: false };
  assert.equal((await ask()).status, 'ok');
  assert.equal(calls, 3);

  for (let i = 0; i < RISK_LOOKUP_CACHE_MAX; i += 1) {
    await ask(`25.1.${Math.floor(i / 256)}.${i % 256}`);
  }
  calls = 0;
  await ask();
  assert.equal(calls, 1, 'the oldest address was dropped');
});

test('service: private addresses and a disabled lookup never reach riskLookup; logs hold no address', async (t) => {
  const env = environment(t);
  const saved = {};
  for (const [key, value] of Object.entries(env)) {
    saved[key] = process.env[key];
    process.env[key] = value;
  }
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const asked = [];
  const warnings = [];
  const settings = { enableGeolocation: true, geoIpProvider: 'local-mmdb' };
  const riskLookup = async ({ ip }) => {
    asked.push(ip);
    throw new TypeError(`no route to ${ip}`);
  };
  const strapi = {
    config: { get: (key) => (key.endsWith('.riskLookup') ? riskLookup : settings) },
    log: { warn: (...args) => warnings.push(args.join(' ')), debug() {}, info() {}, error() {} },
  };
  const service = createGeolocationService({ strapi });
  service.getGeoSettings = async () => settings;
  service.getLocalMmdbIpInfo = async (ip) => ({ ip, _status: 'ok', country: 'Testland' });

  await service.getIpInfo('192.168.1.5');
  await service.getIpInfo('127.0.0.1');
  settings.enableGeolocation = false;
  await service.getIpInfo(IP);
  assert.deepEqual(asked, []);

  settings.enableGeolocation = true;
  const result = await service.getIpInfo(IP);
  assert.deepEqual(asked, [IP]);
  assert.equal(result.riskSource, null);
  assert.ok(warnings.some((line) => line.includes('riskLookup failed: TypeError')));
  assert.ok(warnings.every((line) => !line.includes(IP)));
});
