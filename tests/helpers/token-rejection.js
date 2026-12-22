'use strict';

const assert = require('node:assert/strict');
const { errors } = require('@strapi/utils');

/**
 * Asserts that the session-aware JWT verify rejects a token by throwing a
 * 401 `UnauthorizedError`. A falsy return would make Users & Permissions serve
 * the request with the Public role, so `null` is a failure here.
 *
 * @param {Promise<unknown>} verifyPromise The pending `jwtService.verify()` call.
 * @param {string} [message] Assertion message.
 * @returns {Promise<void>}
 * @throws {assert.AssertionError} When verify resolves or throws another error.
 */
async function assertTokenRejected(verifyPromise, message) {
  await assert.rejects(
    verifyPromise,
    (err) => {
      assert.ok(err instanceof errors.UnauthorizedError, 'rejection is an UnauthorizedError');
      assert.equal(err.message, 'Invalid token.', 'rejection message carries no reason or id');
      return true;
    },
    message
  );
}

module.exports = { assertTokenRejected };
