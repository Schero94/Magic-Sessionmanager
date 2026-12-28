# [4.25.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.24.8...v4.25.0) (2026-12-28)

### What's in this release

**Sign in as another admin** now works on Strapi 5.68. Before, the version guard switched it off there, because the plugin had only been tested up to 5.67.

New and optional: with `riskLookup` in `config/plugins.js`, VPN and Tor data can come from a service or list of your choice instead of the paid MaxMind database. It is off by default.

### Do I need to do anything?

Update the plugin if you run Strapi 5.68 and use **Sign in as another admin**. Everything else already worked on 5.68.

Nothing is required for `riskLookup`. If you set it up, it may send the IP addresses of your users to the service you choose; check your privacy policy first.

### Features

* **risk:** use your own risk data source and support Strapi 5.68 ([#83](https://github.com/Schero94/Magic-Sessionmanager/issues/83)) ([ee4a153](https://github.com/Schero94/Magic-Sessionmanager/commit/ee4a153e513b012d4acaf0192ece495ce2192e37))

### Added

* Config option `riskLookup`, an async function `({ ip, signal }) => ({ isVpn, isTor, isProxy?, isHosting? })`. The Anonymous IP database still comes first and the ASN heuristic last. An error, a missing flag or no answer within 3 seconds counts as "no risk data" and refuses nobody. Answers are kept for one hour, failures for one minute. Lookup results name the source `'custom'`, and `GET /geoip/status` reports `risk.custom.configured`. See README, "Use your own risk source" ([#77](https://github.com/Schero94/Magic-Sessionmanager/issues/77)).

### Fixed

* The version guard of **Sign in as another admin** allows Strapi 5.50 to 5.68 (before: 5.50 to 5.67). The Strapi admin files it relies on were compared with 5.67.0: `reducer.mjs`, `getFetchClient.mjs` and `StrapiApp.mjs` are identical. `features/Auth.mjs` and `core/store/configure.mjs` only add the current page to the login URL when a session ends, which the feature does not use.

### Changed

* Runtime dependencies are raised to their current versions: `sanitize-html` 2.19.0. Each was at least seven days old, and its npm registry signature was verified.
* Development and CI run on Strapi 5.68.0 (`@strapi/strapi`, `@strapi/plugin-users-permissions`, `@strapi/plugin-graphql`) and `@strapi/design-system`/`@strapi/icons` 2.7.0, the versions the Strapi 5.68 admin ships. Peer ranges are unchanged, so older supported Strapi versions keep working.
* Releases are built with semantic-release 26 and its current plugins on Node.js 26. This concerns the release job only; the Node.js range of the plugin is unchanged.

## [4.24.8](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.24.7...v4.24.8) (2026-12-22)

### What's in this release

**Sign in as another admin** now works on Strapi 5.67. Before, the version guard switched it off there, because the plugin had only been tested up to 5.66.

### Do I need to do anything?

Update the plugin if you run Strapi 5.67 and use **Sign in as another admin**. Everything else already worked on 5.67.

### Bug Fixes

* **compat:** enable Sign in as another admin on Strapi 5.67 ([#75](https://github.com/Schero94/Magic-Sessionmanager/issues/75)) ([82164b1](https://github.com/Schero94/Magic-Sessionmanager/commit/82164b10b41a792d94b81e8f17409d7f63d96980))

### Fixed

* The version guard of **Sign in as another admin** allows Strapi 5.50 to 5.67 (before: 5.50 to 5.66). The Strapi admin files it relies on were compared with 5.66.0: `reducer.mjs`, `getFetchClient.mjs` and `StrapiApp.mjs` are identical, and `features/Auth.mjs` only adds `isFetchingPermissions`. The HTTP suites pass on a real Strapi 5.67.0 with Node 22, 24 and 26.

### Changed

* Development and CI run on Strapi, Users & Permissions and GraphQL 5.67.0 with `@strapi/design-system`/`@strapi/icons` 2.6.0, the versions the Strapi 5.67.0 admin ships. Among the components, Design System 2.6 only changes the global focus outline, which now skips elements with `data-slot`; the plugin has none. Peer ranges are unchanged.

## [4.24.7](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.24.6...v4.24.7) (2026-12-22)

### What's in this release

An idle or too old session is now rejected even when the database cannot save that it ended. The README now says to remove the stored token after a 401, because a sign-in request that still sends it gets 401 too.

### Do I need to do anything?

Update if you use the relaxed token check (Strict token check off). In your client, make sure the sign-in request does not send the ended token.

### Bug Fixes

* **auth:** reject idle and expired sessions when saving their end fails ([#73](https://github.com/Schero94/Magic-Sessionmanager/issues/73)) ([6d9dbfd](https://github.com/Schero94/Magic-Sessionmanager/commit/6d9dbfd3592725d2cefb1ec00bc3669925948a79))

Release type: patch (`fix(auth)`). No breaking change.

### Security

* With Strict token check off, a session past its inactivity timeout or maximum age was accepted when the database write that marks it as ended failed. The write error was handled like a failed session check, which relaxed mode allows for up to 10 consecutive errors per minute and process. The token is now rejected with 401 and its reason, and the write error is logged. Revoked sessions, blocked users and Strict token check were not affected.

### Documentation

* README and the Pages site: remove the stored token after a 401. Strapi checks an `Authorization` header on sign-in and password-reset routes too, so a client that still sends the ended token there gets 401 and cannot sign in. The README example now clears the token, and Troubleshooting has a row for it.

## [4.24.6](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.24.5...v4.24.6) (2026-12-22)

### What's in this release

A request with an ended session now gets 401 with `X-Session-Terminated-Reason`, as documented. Before, it was served with the Users & Permissions Public role: 403 without the header on protected routes, and the public answer on routes the Public role allows.

### Do I need to do anything?

Nothing to do if your client handles 401 as described in the README. If it treated 403 as "signed out", check for 401 instead (see Migration). Requests without a token are unchanged.

### Bug Fixes

* **auth:** answer 401 instead of the Public role for ended sessions ([#71](https://github.com/Schero94/Magic-Sessionmanager/issues/71)) ([d473c25](https://github.com/Schero94/Magic-Sessionmanager/commit/d473c25084a23f82aa4d7e1ad2e6553cd780ffb8))

Release type: patch (`fix(auth)`). No breaking change: the README, the Pages site and the settings screen have always documented 401 with `X-Session-Terminated-Reason` for an ended session; 403 was the defect.

### Fixed

* An ended session answers **401** `UnauthorizedError` with `X-Session-Terminated-Reason` on every Content API and GraphQL route. The JWT check returned `null` for a rejected token; Users & Permissions treats a falsy `verify()` result as "no token" and serves the request with the Public role (`strategies/users-permissions.js` `authenticate`, checked in 5.66.0). Protected routes therefore answered 403 and the reason header, which is only added to 401 responses, never arrived. The check now throws `UnauthorizedError` like the original `verify()` does for a bad signature, so Strapi answers 401 "Missing or invalid credentials" and the header and `error.details.reason` are set. This covers every rejection: native session revoked or missing, token without a native session id, revocation record, revocation lookup failure, manual logout or termination, blocked user, maximum age, inactivity, a session ended concurrently, Strict token check without a session record or with an unresolved user, and failed checks in strict mode or after too many errors.
* In relaxed mode a rejection raised inside the session check is no longer treated as a lookup error, so it can never reach the fail-open path.

### Security

* A revoked, idle, expired or blocked session no longer reaches routes the Public role allows. Up to 4.24.5 such a request was answered like an anonymous one (200 with public data) instead of being refused, so the client did not learn that its session had ended. The token never gained more than the Public role's permissions.

### Migration

1. Treat **401** as "session ended or token invalid". Read `X-Session-Terminated-Reason` (`logout`, `manual`, `idle`, `expired`, `blocked`) or `error.details.reason`; expose the header through `strapi::cors` (`expose: ['X-Session-Terminated-Reason']`) for cross-origin apps. A 401 without the header is another token problem, for example Strict token check without a session record.
2. **403** now always means the session is valid and the role lacks the permission. Code that treated 403 as "signed out" must check 401.
3. After a 401, drop the stored token. Public routes keep working without an `Authorization` header; with the ended token they now answer 401.

## [4.24.5](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.24.4...v4.24.5) (2026-12-09)

### What's in this release

"Sign in as another admin" now also works on Strapi 5.66 instead of switching itself off there, and the plugin is tested against Strapi 5.66.0 with Design System 2.5.0.

### Do I need to do anything?

Nothing to do. On Strapi 5.66, update the plugin to use "Sign in as another admin" again.

### Bug Fixes

* **compat:** enable Sign in as another admin on Strapi 5.66 ([#67](https://github.com/Schero94/Magic-Sessionmanager/issues/67)) ([b812643](https://github.com/Schero94/Magic-Sessionmanager/commit/b812643264617c52e15980af99ca9f426a355212))

Release type: patch (`fix(compat)`). No breaking change.

### Fixed

* "Sign in as another admin" is available on Strapi 5.66: the version guard now allows 5.50 to 5.66, and the "not available" message names that range in all five languages. The Strapi admin internals the tab separation relies on (`reducer.mjs` `getStoredToken`, `features/Auth.mjs`, `utils/getFetchClient.mjs`) are byte-identical in `@strapi/admin` 5.66.0 and 5.65.0 (checked 2026-12-09); `StrapiApp.mjs` only adds navigation and form-field APIs.

### Changed

* Development and CI now run on Strapi, Users & Permissions and GraphQL 5.66.0 with `@strapi/design-system`/`@strapi/icons` 2.5.0 (the Design System Strapi 5.66.0 ships). Among the components, Design System 2.4 and 2.5 only change `Alert` (its close button renders only with `onClose`). The plugin uses its own `PersistentAlert` and no DS `Alert`, so nothing in the admin changes. `peerDependencies` unchanged; no runtime dependency had a newer version.
* Development tooling: `eslint-config-prettier` 10.2.0, `globals` 17.15.0, `prettier` 3.10.2, `styled-components` 6.7.0.

### Removed

* Three scoped overrides that Strapi 5.66.0 made redundant: `@strapi/content-manager` → `dompurify` (Strapi now pins 3.5.0), `@strapi/data-transfer` → `ws` (Strapi now pins 8.23.0) and `@microsoft/api-extractor` → `minimatch` (`~11.0.9` resolves to the fixed 11.0.12). The other overrides stay, because a dependent still admits an affected version.

## [4.24.4](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.24.3...v4.24.4) (2026-12-07)


### Bug Fixes

* **release:** publish 4.24.4 with the Strapi 5.65 Sign in as support and current docs ([#65](https://github.com/Schero94/Magic-Sessionmanager/issues/65)) ([19da9b1](https://github.com/Schero94/Magic-Sessionmanager/commit/19da9b12622423722915d9ab0380e18a3c69648f))


### Release

* Patch release on request. The plugin code is the same as 4.24.3, which already enables **Sign in as another admin** on Strapi 5.65 (tested with Strapi 5.50 to 5.65). The README shipped in the package now describes the version guard rehearsal below. If **Sign in as** is still disabled on Strapi 5.65 ("Not available on Strapi 5.65.0"), the app still runs 4.24.2 or older: update the plugin and rebuild the admin panel (`npm run build`).

### CI

* The compatibility canary could not raise the **Sign in as** version guard for Strapi 5.65: one admin test matched the version with an escaped regular expression (`/5\.65\.0/`), which the canary's version shift does not rewrite, so the shifted test failed, no pull request was proposed and the feature stayed off until 4.24.3. The test now compares plain text, and the new step "Version guard rehearsal" (`npm run test:guard-rehearsal`) applies the canary's bump for the next Strapi minor on every pull request and runs the affected tests, so this cannot happen silently again. No change to the published plugin.

## [4.24.3](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.24.2...v4.24.3) (2026-12-07)


### Bug Fixes

* **impersonation:** allow sign in as another admin on Strapi 5.65 ([#63](https://github.com/Schero94/Magic-Sessionmanager/issues/63)) ([0583be2](https://github.com/Schero94/Magic-Sessionmanager/commit/0583be223e3a2b2c4dc86da1041ac55acabe7365))

## [4.24.2](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.24.1...v4.24.2) (2026-12-07)


### Bug Fixes

* **deps:** patch dompurify, tar and minimatch advisories (2026-12-07) ([#61](https://github.com/Schero94/Magic-Sessionmanager/issues/61)) ([d683999](https://github.com/Schero94/Magic-Sessionmanager/commit/d683999a40fe049c84a715f5d6d0cc363052ec72))


### Security (development dependencies only, no change to the published package)

* `dompurify` 3.4.17 → 3.5.0 inside `@strapi/content-manager` ([GHSA-qm7q-q8h9-jg8q](https://github.com/advisories/GHSA-qm7q-q8h9-jg8q), moderate, and [GHSA-hrxw-jjj6-2g2j](https://github.com/advisories/GHSA-hrxw-jjj6-2g2j), high: with `SAFE_FOR_TEMPLATES: true`, sanitized output can turn back into a `{{…}}` template expression when it is parsed again; fixed in 3.5.0). Scoped override `"@strapi/content-manager": { "dompurify": "^3.5.0" }`: `@strapi/content-manager` pins 3.4.17 exactly, and the newest release (5.65.0) still does. Its Wysiwyg sanitizer does not set `SAFE_FOR_TEMPLATES`, so the vulnerable path was not reachable. Remove the override once `@strapi/content-manager` depends on dompurify 3.5.0 or newer.
* `tar` 7.5.22 → 7.5.24 inside `@strapi/data-transfer` and `@strapi/cloud-cli` ([GHSA-ph3c-p786-j4rp](https://github.com/advisories/GHSA-ph3c-p786-j4rp), high: a PAX `size=Infinity` header passes validation; fixed in 7.5.24). Scoped overrides `"@strapi/data-transfer": { "tar": "^7.5.24" }` and `"@strapi/cloud-cli": { "tar": "^7.5.24" }`: both pin 7.5.22 exactly, including in 5.65.0. Remove them once Strapi depends on tar 7.5.24 or newer.
* `minimatch` 11.0.8 and 11.0.9 → 11.0.10 ([GHSA-3924-r96c-gp9w](https://github.com/advisories/GHSA-3924-r96c-gp9w), low: a `__proto__` key in the options can poison the shared matcher cache; fixed in 11.0.10). The copies under `eslint` were updated by a lockfile refresh, and the existing scoped overrides for `@strapi/cloud-cli`, `nodemon`, `@microsoft/api-extractor` and `@vue/language-core` now require `^11.0.10`.
* Not fixable here: seven further `tar` advisories (GHSA-p96f-8xj2-g85p, GHSA-rgjp-p5j7-w36x, GHSA-jmj2-9c5q-vw73, GHSA-3wwj-8j6r-q339, GHSA-4pf9-5fpx-xmr6, GHSA-6wwr-g865-f46r, GHSA-98v3-7xjr-fg83) are fixed only in tar 8. tar 8.1.4 still breaks `@strapi/data-transfer`: its backup import passes `new tar.Parser()` to `stream.pipeline()`, which tar 8 no longer supports (`ERR_INVALID_ARG_TYPE`, checked 2026-12-07). tar is only used by the development Strapi's import, export and Cloud CLI and by the `npm` CLI bundled in the release tooling. This plugin never reads tar archives. These alerts are dismissed until Strapi moves to tar 8.

## [4.24.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.24.0...v4.24.1) (2026-12-01)


### Bug Fixes

* **deps:** raise runtime dependency floors and ship the 2026-12-01 security fixes ([#60](https://github.com/Schero94/Magic-Sessionmanager/issues/60)) ([8f6350a](https://github.com/Schero94/Magic-Sessionmanager/commit/8f6350a530586d89889724ddc3cfb4799221b131))


Release type: patch (`fix(deps)`).

### Changed

* Raised the floors of runtime dependencies (same majors, `^` ranges kept; `peerDependencies` unchanged): `sanitize-html` ^2.18.0 → ^2.18.2, the version CI tests. `@strapi/utils` ^5.0.0 → ^5.50.0, the `@strapi/strapi` peer floor: every supported host already has 5.50.0 or newer, and the plugin keeps resolving to the host's copy.
* Changes since 4.24.0 that this release publishes: the lockfile and override updates of #56, #57 and #59 below.

### Security

* **Ships with this release.** `sanitize-html` ^2.18.2 excludes 2.18.0 ([GHSA-c9rx-x947-fp3h](https://github.com/advisories/GHSA-c9rx-x947-fp3h), moderate: unbounded recursion when re-sanitizing the fallback of a discarded iframe; affected 2.18.0, fixed in 2.18.1). An install of this version no longer accepts the affected release.
* **Reaches your Strapi app only through its own lockfile.** These packages come from Strapi itself, not from a range this plugin sets, so a new plugin version cannot move them:
  * `cross-spawn` ≥ 7.1.0 (critical, Windows only): `@strapi/utils` → `execa@5.1.1` → `cross-spawn ^7.0.3` already allows the fix. Run `npm update cross-spawn` in the app.
  * `ws` ≥ 8.23.0 in the Strapi transfer CLI: `@strapi/data-transfer` (a dependency of `@strapi/strapi`) pins `ws` 8.21.2 exactly, up to 5.64.0, so `npm update ws` does not reach it. The app can add the same scoped override as this repository, `"overrides": { "@strapi/data-transfer": { "ws": "^8.23.0" } }`, to its own `package.json` until Strapi raises the pin.
  * `glob` and `minimatch` pinned by `@strapi/core`, `@strapi/admin` and `@strapi/cloud-cli`: the same applies. The scoped `overrides` below can be copied into the app's `package.json`.
  npm reads `overrides` only in the root project, so the overrides in this repository fix its own development tree and never reach an app that installs the plugin.
* **Development and CI only** (no effect on an install): `terser` (build tooling), the `minimatch` copies in the build tooling of `@strapi/sdk-plugin`, and the `npm` CLI bundled in semantic-release.

Details per advisory:

* `cross-spawn` 7.0.6 → 7.1.2 by lockfile refresh ([GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), critical: command injection on Windows when spawning batch files; fixed in 7.1.0). Paths: `@strapi/utils` → `execa@5.1.1` → `cross-spawn`, plus eslint, semantic-release and `@strapi/sdk-plugin` (development only). The plugin does not pin `cross-spawn`: `execa`'s range `^7.0.3` already allows 7.1.x, so a Strapi app picks up the fix from its own lockfile with `npm update cross-spawn`.
* `glob` 13.0.7 → 14.0.7 ([GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c), moderate: `ignore` patterns lack the `braceExpandMax` limit; affected 13.0.5 to 14.0.5, fixed only in 14.0.6, with no fixed 13.x). Two scoped `overrides` in `package.json`, both for the development Strapi used by build and tests:
  * `"@strapi/core": { "glob": "^14.0.7" }`: `@strapi/core` 5.64.0 pins `glob` 13.0.7 exactly, and the newest release (5.64.0) still pins 13.0.7. `@strapi/core` only calls `glob(pattern, { cwd })` in its file loader, with the patterns `*/*.*(js|json)`, `**/content-types/**/schema.json` and `**/strapi-server.js`; glob 13.0.6 and 14.0.7 return the same files for them. Remove the override once `@strapi/core` depends on glob 14.0.6 or newer.
  * `"@strapi/admin": { "rimraf": "^6.1.4" }`: `@strapi/admin` pins `rimraf` 6.1.3, which depends on `glob` ^13. rimraf 6.1.4 depends on glob ^14. Remove the override once `@strapi/admin` depends on rimraf 6.1.4 or newer.
* `minimatch` 11.0.1 → 11.0.10 inside `@strapi/cloud-cli` ([GHSA-cf2h-pxjq-68xw](https://github.com/advisories/GHSA-cf2h-pxjq-68xw), high: quadratic compile time for long wildcard patterns; affected 11.0.0 to 11.0.6, fixed in 11.0.7). Scoped override `"@strapi/cloud-cli": { "minimatch": "^11.0.7" }` in `package.json`, for the development Strapi only: `@strapi/cloud-cli` 5.64.0 pins `minimatch` 11.0.1 exactly, and the newest release (5.64.0) still does, so a lockfile refresh cannot reach the fix. `@strapi/cloud-cli` only calls `minimatch(path, pattern, { matchBase: true, dot: true })` to skip ignored files when it packs a project for a Strapi Cloud deploy. 11.0.10 has the same exports and options; it only drops Node 18 from `engines`, which this repo does not support anyway. Remove the override once `@strapi/cloud-cli` depends on minimatch 11.0.7 or newer.
* `minimatch` 9.0.9, 10.2.3 and 10.2.6 → 11.0.10 ([GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4), moderate: `minimatch.escape()` output can match more or less than the literal input; affected 7.4.0 to 11.0.7, fixed only in 11.0.8, with no fixed 9.x or 10.x). Three scoped `overrides` in `package.json`, all for build tooling pulled in by `@strapi/sdk-plugin` (development only), because no parent release reaches the fix:
  * `"nodemon": { "minimatch": "^11.0.8" }`: nodemon 3.1.14, the newest release, depends on `minimatch` ^10.2.1.
  * `"@microsoft/api-extractor": { "minimatch": "^11.0.8" }`: api-extractor pins `minimatch` 10.2.3 exactly, and the newest release (7.60.2) still does. It comes in through `vite-plugin-dts` 4.5.4.
  * `"@vue/language-core": { "minimatch": "^11.0.8" }`: `vite-plugin-dts` 4.5.4 (the newest 4.x, which `@strapi/sdk-plugin` requires) pins `@vue/language-core` 2.2.0, which depends on `minimatch` ^9.0.3.
  All three only call the named `minimatch(path, pattern)` function, which 11.x keeps unchanged; 11.x drops the `AST` and `makeRe` exports, which none of them uses, and none of them calls `escape()`. The same copies were also below the older [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) fix (11.0.1), which this clears too. Remove each override once its parent depends on minimatch 11.0.8 or newer.
* `terser` 5.51.2 → 5.51.4 by lockfile refresh ([GHSA-6jpm-p5cq-9q44](https://github.com/advisories/GHSA-6jpm-p5cq-9q44), moderate: the `sourcesContent` of an input source map leaks into the output even with `includeSources: false`; fixed in 5.51.3). Build tooling only (vite and the webpack minimizer of the development Strapi); every dependent range (`^5.x`) already allows the fix.
* `ws` 8.21.2 → 8.23.1 ([GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr), high: memory exhaustion through unbounded automatic pong responses; fixed in 8.23.0). Development only: `@strapi/data-transfer` (the development Strapi's transfer CLI) pins `ws` 8.21.2 exactly, and the newest release (5.64.0) still does. Scoped override `"@strapi/data-transfer": { "ws": "^8.23.0" }` in `package.json`. `webpack-bundle-analyzer` (`^8.19.0`) shares the same copy. Remove the override once `@strapi/data-transfer` depends on ws 8.23.0 or newer.
* Not fixable here, `react-router` 6.30.6 ([GHSA-7m2v-44vx-v55w](https://github.com/advisories/GHSA-7m2v-44vx-v55w), moderate: open redirect through a tab character in `redirect()` paths; affected 6.4.0 to 7.18.2, fixed only in 7.18.3 and 8.3.1, with no fixed 6.x). Strapi 5's admin requires `react-router-dom` 6, so it stays on 6.30.6 (development dependency and peer only; the Strapi app supplies its own copy). The vulnerable code is not used: exploiting it needs `redirect()` (or `redirectDocument()`) in a route `loader` or `action` with an attacker-controlled destination. This plugin's admin code imports neither, and the Strapi admin creates its data router (`createBrowserRouter`) with `lazy` routes only, with no `loader` or `action` and no `redirect()` call.
* Known, not fixable here: the `npm` CLI bundled in `@semantic-release/npm` (release tooling, CI only) ships its own `glob` 13.0.6. Bundled packages cannot be overridden, and every npm release up to 12.2.3 bundles glob ^13.0.6. `npm audit` keeps reporting this moderate finding until npm bundles glob 14.0.6 or newer.
* Known, not fixable here: the `npm` CLI bundled in `@semantic-release/npm` (release tooling, CI only) also ships its own `minimatch` 10.2.5. Bundled packages cannot be overridden; it stays until npm bundles minimatch 11.0.8 or newer.

# [4.24.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.23.2...v4.24.0) (2026-12-01)


### Features

* in-process events on strapi.eventHub for host code (e.g. Novu) ([#54](https://github.com/Schero94/Magic-Sessionmanager/issues/54)) ([92ca2cb](https://github.com/Schero94/Magic-Sessionmanager/commit/92ca2cb75ab69fcd90fb2955afcd549960cb4161))


Release type: minor (`feat`).

### Features

* **In-process events for host code.** New setting **In-process events** (`enableInAppEvents`, off, Configuration › Alerts). When on, every selected event that belongs to a security log event (`login.new_device`, `login.impossible_travel`, `login.failed`, `login.refused`, `lockout`, `lockout.lifted`, `session.limit`, `password.changed`, `user.not_me`) is also emitted on `strapi.eventHub` as `magic-sessionmanager.<event>`, with the signed webhook body `{ id, event, createdAt, data }`. Host code can trigger notifications (for example Novu) without a webhook. Emits run off the request path; listener errors are caught and logged. The switch counts as a target for new-device detection, so `login.new_device` works without alert emails or a webhook. It is a protected setting (**Change protected settings**).

### Migration

* None. The setting is off by default. DB lifecycle hooks on the plugin's tables (for example `afterCreate` on `plugin::magic-sessionmanager.security-event`) never fired for security events, which are written in batches; use the in-process events instead.

## [4.23.2](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.23.1...v4.23.2) (2026-11-25)


### Bug Fixes

* impersonation red-team findings (token routes blocked, own-entries subset, live re-checks of starter and target, bounded sessions, audit attribution) ([#49](https://github.com/Schero94/Magic-Sessionmanager/issues/49)) ([6bd460f](https://github.com/Schero94/Magic-Sessionmanager/commit/6bd460f1ab5694a4d2732f4b84ece91705cbdbf9))


Release type: patch (`fix`). Red-team review of every impersonation feature (app users, View permissions, Sign in as another admin). Proven against Strapi 5.64.0 (packed tarball on an isolated host, SQLite and PostgreSQL, legacy and refresh mode) and 5.50.0; none of the findings is reachable without an admin account that holds an impersonation permission.

### Security

* **F1 (high): Sign in as could read and mint the other admin's admin tokens.** Strapi returns the decrypted key of an admin token to its owner only (`GET /admin/admin-tokens/:id`). The impersonation session is the owner to Strapi, so a read-only sign-in could read the other admin's personal admin token, a credential that keeps working after the impersonation ends and that the starting admin cannot read themselves; with **Allow changes** it could also create a new one (`/admin/admin-tokens` was missing from the identity routes). Every request of an impersonation session to `/admin/admin-tokens…`, `/admin/api-tokens…` and `/admin/transfer/tokens…` is now refused with 403 `impersonation-identity`, reads included.
* **F2 (high): "own entries" permissions passed the subset check.** Conditions such as `admin::is-creator` ("only own entries") are evaluated for the signed-in admin. An admin with "read/update own entries" could sign in as another admin with the same permission and read and change that admin's entries, which their own permission never reaches. For **Sign in as**, a conditional permission of the other admin now counts as covered only when the starting admin holds it without conditions (403 `not-subset` otherwise). View permissions (no session) is unchanged.
* **F3 (medium): a role change during a sign-in widened it.** The subset check ran at the start and the code exchange only; Strapi computes permissions on every request, so promoting the other admin (to Super Admin, or a permission the starting admin lacks) while a sign-in ran gave the impersonation those permissions. Every request of the session now re-checks the other admin (active, no Super Admin, still within the starting admin's permissions) and ends the sign-in otherwise.
* **F4 (medium): impersonations outlived the starting admin.** Deactivating the starting admin, removing their impersonation permission or the starting admin signing out did not end a running impersonation of an app user or an admin (up to 60 or 30 minutes). Every request of an impersonation (Content API, GraphQL and admin) now re-checks that the starting admin is active, still holds plugin access and the start permission, and is still signed in on the device that started it; otherwise the impersonation ends (401 `impersonation-revoked`, `impersonation.ended` with `meta.endReason: 'revoked'`). A passed check is trusted for at most 5 seconds per process.
* **Audit (low): Content Manager activity during a sign-in named the wrong admin.** With **Admin content activity** on, what was opened or changed while signed in as another admin was recorded for that other admin. It is now recorded for the real admin, with `meta.impersonating` (the other admin) and `meta.impersonation`.
* **Hardening: the Strapi session of an app-user impersonation (refresh mode) now expires with the impersonation** (`expiresAt` and `absoluteExpiresAt`), so its refresh token stops working on its own even if the plugin is switched off or removed.

### Migration

* The impersonation table gets the private `actorDeviceId` column; Strapi adds it at start-up. Impersonations that run during the upgrade have none and keep running while the starting admin has any active admin session.
* A role that should sign in as admins with "own entries only" permissions now needs those permissions without conditions.

## [4.23.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.23.0...v4.23.1) (2026-11-25)


### Bug Fixes

* **admin:** clear View permissions matrix, one wording, sorted settings and shorter click paths ([#48](https://github.com/Schero94/Magic-Sessionmanager/issues/48)) ([9aa10ef](https://github.com/Schero94/Magic-Sessionmanager/commit/9aa10ef989d597f91d6a4d234c0c537799c78856))

# [4.23.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.22.1...v4.23.0) (2026-11-25)


### Features

* sign in as another admin in an isolated tab, read-only by default, with audit and version guard ([#47](https://github.com/Schero94/Magic-Sessionmanager/issues/47)) ([16915a5](https://github.com/Schero94/Magic-Sessionmanager/commit/16915a51aaa607a9e1ac30c356e5153ecc67fe51))


Release type: minor (`feat`). Adds **Sign in as another admin**: a real admin session of another admin in a separate browser tab, read-only unless changes are allowed. No breaking change: the 4.21 permission preview stays, under the new name **View permissions**.

### Features

* **Sign in as another admin.** Session Manager › Admin panel › row action **Sign in as** (key icon). The dialog asks for a reason, 15 or 30 minutes and **Allow changes** (off by default, with a warning that changes show as made by the other admin). **Open tab signed in as …** opens a new tab with that admin's menu and permissions and a bar on every page: who, read-only or changes allowed, time left, **End impersonation**. The starting admin's other tabs stay signed in as themselves.
* New permission **Sign in as another admin** (`plugin::magic-sessionmanager.impersonate.admins.sign-in`). The Super Admin role holds it automatically; other roles only when granted. The **Allow impersonation** switch must be on.
* The server creates the session with `strapi.sessionManager('admin').generateRefreshToken` on its own device id (`msm-admin-impersonation-…`), marks it in the session metadata, lets it expire with the impersonation and keeps the refresh token on the server. A one-time code (60 seconds, single use, only for the starting admin) in the URL fragment hands it to the new tab.
* Read-only by default: a server middleware refuses every non-GET admin request of the session (403 `impersonation-read-only`), except Strapi's read-only permission check. Never allowed, even with **Allow changes**: the other admin's account, password and sessions, admin users, roles, API and transfer tokens, SSO providers, sign-in and password routes and every change route of this plugin (403 `impersonation-identity`).
* `POST /admin/logout` from the impersonation tab ends only the impersonation; Strapi's logout (which without a device id deletes every session of the signed-in admin) never runs for the other admin.
* Ending: the bar, **Active impersonations** (now also on the Admin panel page), Strapi's **Log out** in the tab, signing out in the starting admin's own tab, the switch, or the end of the duration. Only the impersonation's own session is deleted.
* Attribution: every allowed change is recorded as `impersonation.write` with the real admin as actor and `meta.impersonating`, `meta.method`, `meta.route` and `meta.status`; refused requests as `impersonation.refused` (`call-read-only`, `call-identity`). New filter **Impersonation** in the admin sign-in history.
* Version guard: enabled only on the Strapi releases it was tested against (5.50 to 5.64). On any other release **Sign in as** is disabled with the reason and the server answers 403 `unsupported`. `GET /impersonation/status` reports `adminSignIn: { supported, version, reason, durations }`.
* New routes: `POST /impersonation/admins/:adminId/sign-in`, `POST /admin-impersonation/exchange`, `GET /admin-impersonation/self`, `POST /admin-impersonation/self/end`. `GET /impersonation/active` rows carry `allowChanges`; `handoff` can be `admin-session`.

### Changed

* "View as admin" is now **View permissions** (row action, dialog title "Permissions of …", permission display name "View admin permissions (read-only preview)"). Same permission id, route and behaviour.

### Migration

* Nothing to do. The impersonation table gets the `allowChanges` column (default false); Strapi adds it at start-up.
* To use the feature, grant **Sign in as another admin** to the roles that need it (Super Admin has it). With **Allow changes**, Strapi's own "Last edited by", history and audit log show the other admin as the author; the plugin's security log is the record of who really made the change. Agree its use with your works council where one exists (see README › Impersonation).

## [4.22.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.22.0...v4.22.1) (2026-11-25)


### Bug Fixes

* second security review (GraphQL mutations while impersonating, socket-based client IP, lockout via auth callback, success resets only the account counter, smaller fixes) ([#45](https://github.com/Schero94/Magic-Sessionmanager/issues/45)) ([c208702](https://github.com/Schero94/Magic-Sessionmanager/commit/c2087025d098ab1c64022123af2caaa477307953))


Release type: patch (`fix`). Fixes every finding of the second security review of 4.21.0 (two High, two Medium, five Low, eight hardening items). The settings API stays compatible: `trustedProxies: true` is still accepted. Read the migration notes: three settings now need **Change protected settings**, `trustedProxies: true` no longer reads proxy headers, and a `SESSION_ENCRYPTION_KEY` shorter than 32 bytes now logs an error at every start (it still starts; the next major version will refuse it).

### Security

* **H1: impersonation restrictions now cover GraphQL.** Strapi's body parser skips the GraphQL endpoint and Apollo's persisted queries send only a hash, so the request guard never saw GraphQL operations: an impersonating admin could change the user's email with `updateUsersPermissionsUser` and then reset the password. The plugin now adds an Apollo Server plugin to `plugin::graphql.apolloServer.plugins` (next to the host's own plugins) that refuses **every mutation** of an impersonated request in `didResolveOperation`, after Apollo has resolved the operation. This covers aliases, fragments, persisted queries and batched requests. The answer is 403 with `errors[0].extensions.code` `FORBIDDEN` and `extensions.error.details.reason` `impersonation-mutation`, recorded as `impersonation.refused` (`call-mutation`). Queries still work.
* **H2: the client IP no longer comes from client-set headers.** With `server.proxy.koa` on, or the `trustedProxies` switch on, the plugin read `CF-Connecting-IP`, `True-Client-IP`, `X-Real-IP` or the left-most `X-Forwarded-For` entry. It ignored `maxIpsCount` and `ipHeader`. So any client could bypass the IP lockout, pass country rules and forge stored addresses. The plugin now uses Koa's `ctx.request.ip`, which follows `server.proxy.koa`, `ipHeader` and `maxIpsCount`, and the custom header chain is gone. `trustedProxies` becomes a list of proxy addresses or CIDR ranges (up to 50): only a request whose TCP peer is on the list has its `X-Forwarded-For` read, and the client is the right-most entry that is not on the list. The admin UI shows it as a text field ("Trusted proxies") instead of the switch.
* **H2: `trustedProxies` and `maxFailedLogins` need Change protected settings.** Before, an admin with plugin access only could turn on proxy trust or raise the IP threshold.
* **M1 and L2: the lockout counts every sign-in path, and only wrong passwords.** The lockout matched the exact path `POST /api/auth/local`, so `/api/auth/local/`, `/API/auth/local` and the GraphQL `login` mutation still accepted guesses while an address was locked. It now runs inside Users & Permissions' `auth.callback` controller, which every spelling and GraphQL call. The controller is wrapped in the plugin's `register` phase, before Strapi builds the router. Only Users & Permissions' "Invalid identifier or password" counts. Refusals by the session limit, country rules, a blocked or unconfirmed account no longer count, so a shared office address is not locked by them. Magic Link routes keep the path check, which now also normalises case and slashes, and counts only 400 and 401 answers.
* **Hardening 3: the pre-sign-in location check covers every path too.** It runs in `auth.callback`, `register`, `resetPassword` and `emailConfirmation`, including the GraphQL mutations, and the path check normalises case and slashes.
* **M2: a successful sign-in no longer resets the address counter.** It cleared both counters, so an attacker could guess 4 times, sign in to their own account, and repeat without limit. A success now clears only the account counter and gives back its own reserved attempt on the address.
* **L1: the account lockout can no longer lock the owner out of their usual places.** Trusted addresses are no longer counted or refused by the account counter either. A sign-in from a known device (the app's `deviceId` of an earlier sign-in of that account) passes an account lock. The lock email goes out at most once per account per window, using a counter shared by all processes.
* **L3: the data export no longer shows the internal impersonation reason or the admin id.** `GET /my-data` showed impersonation events with `meta.reason` and `meta.startedBy`. They now show "An administrator opened your account" (ended: "The administrator access to your account ended"; refused: "An administrator access to your account was refused"), the time and the duration only. The reason stays in the admin log and in the optional email, and the dialog hint now says so.
* **L4: "View as admin" no longer reveals which admin ids are Super Admins.** Without `admin::users.read`, a Super Admin target answers the same 404 as an unknown id. The refusal is still logged as `super-admin`.
* **L5: the "This wasn't me" token stays out of access logs.** New emails carry the token in the URL fragment (`/not-me#token=…`), which browsers never send to the server. The page copies it into its form with a script allowed by its CSP hash (`script-src 'sha256-…'`). Links with `?token=` from earlier emails keep working until they expire (72 hours).
* **Hardening 1:** the webhook address check also blocks the IPv4-compatible (`::/96`) and IPv4-translated (`::ffff:0:0:0/96`) IPv6 forms.
* **Hardening 2:** a webhook delivery now has a 10-second total deadline (`AbortSignal.timeout`). Before, the 5-second idle timeout let a slow receiver hold a delivery for ever.
* **Hardening 4:** an active impersonation is read on every request instead of being cached for 5 seconds, so ending it on one process takes effect on every process at once.
* **Hardening 5:** a new signed-webhook URL is saved only together with the secret (400 on `genericWebhookSecret` otherwise), so the stored secret never signs events sent to another host.
* **Hardening 6:** the alert email templates (`emailTemplates`) need **Change protected settings**. They go to app users from your address, so they could be used for phishing.
* **Hardening 7:** rate limits and the IP lockout count an IPv6 client per /64.
* **Hardening 8:** CSV exports also escape a formula after U+061C (Arabic letter mark) and U+180E (Mongolian vowel separator).
* **Hardening 9:** a `SESSION_ENCRYPTION_KEY` shorter than 32 bytes logs an error at every start, in every environment, and is recorded once per key in the security log as `config.encryption-key.weak` (shown as **Weak encryption key** under Settings and log access, actor System). The key itself is never logged. It is not refused, because a patch release must not stop an installation from starting. **The next major version will refuse to start with a key shorter than 32 bytes.** Unchanged: production refuses to start without a key.
* **Hardening 10:** a signed-webhook URL whose host is a non-public IP literal (`127.0.0.1`, `0x7f000001`, `[::1]`, `169.254.169.254`, …) is refused when it is saved, not only when it is sent.

### Changed

* The Users & Permissions `auth` controller actions `callback`, `register`, `resetPassword` and `emailConfirmation` are wrapped. A host that overrides them in `src/extensions/users-permissions/strapi-server.js` keeps its override: the plugin wraps the resolved action. The original actions are restored on `destroy`.
* Development: `@strapi/plugin-graphql` 5.64.0 is a devDependency for the GraphQL tests, and the development host moves to Strapi 5.64.0. The new real-HTTP suite `tests/isolated-security-review2-http.test.js` runs on SQLite and PostgreSQL, in both JWT modes and on the 5.50.0 floor.

### Migration

* **Behind a reverse proxy:** set `server.proxy: { koa: true, maxIpsCount: <number of proxies> }` in `config/server.js` (Strapi 5.52+), or list your proxies in **Login protection › Client IP address › Trusted proxies** (`trustedProxies: ['10.0.0.0/8']`). Without either, every request shows the proxy's address. On Strapi 5.50 and 5.51 Koa has no `maxIpsCount`; use the `trustedProxies` list there.
* **`trustedProxies: true`** (switch on, or `true` in `config/plugins.js`) no longer reads proxy headers. A stored `true` is changed to an empty list at start-up, a configured `true` is read as empty, and both log a warning. If you relied on `CF-Connecting-IP` or `X-Real-IP`, configure Koa (`proxy.ipHeader`, `maxIpsCount`) or list the proxy addresses.
* **Roles with plugin access only** can no longer change `maxFailedLogins`, `trustedProxies` or the email templates (403, `settings-update-permission`). Sending the stored values back still saves the rest of the form. Grant **Change protected settings** to roles that should change them.
* **`SESSION_ENCRYPTION_KEY` shorter than 32 bytes:** nothing breaks in this release, but every start logs an error, and the next major version will refuse to start. Plan the change before you upgrade to that major: generate a new key (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) and treat it as a key rotation. Stored encrypted tokens and webhook secrets become unreadable, so users sign in again and the webhook secret must be entered again.
* **Lockout:** refusals by other rules no longer count as failed sign-ins, and an own successful sign-in no longer clears the address. An address that signs in correctly most of the time but also fails often can now reach the IP threshold sooner. Add office or backend addresses to the trusted addresses.
* **Account lock:** trusted addresses are no longer refused or counted by the account counter.
* **Signed webhook:** changing the URL over the API needs `genericWebhookSecret` in the same request. A stored URL with a non-public IP literal is read as empty (it could never be delivered).
* **GraphQL:** clients that relied on mutations during an impersonation now get 403 `FORBIDDEN`.
* **"This wasn't me":** if your frontend rewrites or proxies the link, keep the `#token=…` fragment.

# [4.22.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.21.0...v4.22.0) (2026-11-25)


### Features

* app-user security activity with its own permission, full page and Content Manager panel ([#43](https://github.com/Schero94/Magic-Sessionmanager/issues/43)) ([8716281](https://github.com/Schero94/Magic-Sessionmanager/commit/8716281cb2f9a5599be5579d9e51d39b50f3d49e))


Release type: minor (`feat`). Additive: one RBAC action (`user-activity.read`, "View app-user security activity"), two read-only admin routes and new admin screens; no stored data changes. Four app-user event labels are shorter (see Changed), and a refused request during an impersonation now names the impersonated user (see Changed).

### Features

* **Security activity of app users.** The app-user events the plugin has written to the security log since 4.17 (failed and refused sign-ins, lockouts and unlocks, session limits, the sign-out after a password change, new devices, impossible travel, "This wasn't me", personal data exports and impersonations of app users) were recorded but shown nowhere. They now have three places, all with the 4.19 event table, details dialog, colours, filters, pagination and CSV export:
  * **App users tab › Security activity**: the latest eight events with **Show all**.
  * **Full page** `/plugins/magic-sessionmanager/app-users/activity`: filters for the kind of event (Failed and refused sign-ins, Lockouts and unlocks, New devices / impossible travel / "This wasn't me", Session limit and password change, Personal data exports, Impersonation), the period and one user (**Show only events of …** in the details), Strapi's pagination and CSV export. Filters, page and user are in the URL.
  * **Content Manager › user › Sessions panel › Security activity**: the latest three events of that user and **Show all security activity**, which opens the page filtered to the user.
* **Plain words for every event.** Each event has its own label, colour and icon, and a second line that says what happened, for example "Account locked for 15 minutes after 5 failed sign-ins", "Session limit of 3 reached", "9100 km from the last sign-in, 4550 km/h · DE to US", "The user downloaded 4 sessions and 12 security events". The details dialog adds **What happened**, the user, who did it (an admin, or **Automatic**), the address, place, browser, operating system, user agent and event id, and **Open user** (Content Manager) when the reader may see the user. All text in English, German (Sie), French, Spanish and Portuguese.
* **New permission "View app-user security activity"** (`plugin::magic-sessionmanager.user-activity.read`, Settings › Roles › Plugins › Session Manager › General). Super Admin holds it automatically; other roles only when granted. It guards both new routes and every new screen; without it nothing is requested.
* **API.** `GET /magic-sessionmanager/user-activity` (`event` = `all`, `failed`, `lockouts`, `suspicious`, `sessions`, `privacy`, `impersonation`; `userId` = documentId; `from`, `to`, `page`, `pageSize` 1-100; unknown keys are a 400) and `GET /magic-sessionmanager/user-activity/export` (500-row keyset batches, `cursor`). Rows: `id`, `event`, `at`, `target`, `user` (`{ id, documentId, email, username }`), `actor` (`{ type: 'admin' | 'system', id, name }`), `details` (numbers and codes of the event), `ipAddress`, `ipAnonymized`, `location`, `browser`, `os`, `deviceType`, `userAgent`; `meta.identity` says what was visible.

### Security and privacy

* **Identities as in Strapi (4.16.1 rules).** A user's email and username are returned only when the reader may read that user in the Content Manager (`plugin::content-manager.explorer.read` on `plugin::users-permissions.user`, including conditions and field-level permissions on `email` and `username`); otherwise the screens show "User #id". Admin names need `admin::users.read` ("Admin #id" otherwise). The reason an admin gave for an impersonation is returned only to readers who hold **Impersonate app users**. No entry titles, typed identifiers, device hashes, socket addresses or tokens are ever returned.
* **No admin data through the app-user view.** Events an admin caused (lock lifted, impersonation) store the admin's own request; their IP address, browser and user agent stay with the admin activity (**View admin activity**) and are never returned here.
* **Export audit.** Every export of the app-user activity records an always-on `security-log.read` event (`list: 'user-activity'`, `exported: true`, `via: 'admin-panel'` or `'admin-token'`); reads with an admin API token are recorded as for the admin lists since 4.17 (once per token and list within 5 minutes). The admin **Security activity** page shows them as **Security log exported** / **Log read with an API token** under **Settings and log access**.
* **Privacy settings apply when reading.** Events older than the security log retention are hidden at once (the daily retention run deletes them); with **Anonymise IP addresses** on, older full addresses are shown shortened; with **Store IP addresses** off, no address and no place is returned. No location is looked up when reading; a place appears only where the opt-in location lookup stored one.

### Fixed

* **Keyboard access to the event tables (also the 4.19 admin lists).** The column headers did not pass on the grid coordinates the DS table gives its cells, so no cell had `tabIndex=0` and Tab skipped every Security activity, Sign-in history and Activity table; only a mouse could open an event's details. Tab now enters the table once, the arrow keys move between cells and Enter or Space on the eye opens the details, as in Strapi's own tables.
* **Filter chips.** The removable "Admin: …" / "User: …" filter used the DS Tag, whose remove button is 28 × 28 px; it is now a DS IconButton of 32 px (WCAG 2.5.8, the plugin's mobile rule).

### Changed

* The labels of four app-user events are shorter, because they only appear in the App users view: "Sign-in failed", "Sign-in refused", "Locked out", "Lock lifted" (were "App user sign-in failed", "App user sign-in refused", "App user locked out", "Lockout lifted"). Impersonation events have one label each (started, ended, timed out, request refused) instead of one shared label.
* A request refused during an impersonation (`impersonation.refused`, `meta.refusal: call-*`) now stores the impersonated user as target instead of none, so it appears in that user's activity and is deleted with the account. Older rows keep `targetId: null` and show "Unknown account".
* Internal: the three security log lists share one event table component and one query schema module (`server/src/utils/event-query.js`); the admin lists look and behave as before.

### Migration

* Nothing to do. Strapi adds the new permission to the Super Admin role at start-up. Grant **View app-user security activity** to other roles that should see the app-user events (it shows personal data: emails, IP addresses, devices).
* Webhook deliveries are not written to the security log, so the new view has no webhook events.

### Tests

* `tests/isolated-user-activity-http.test.js` (real Strapi, SQLite and PostgreSQL in CI, and the 5.50 floor): RBAC (anonymous 401, Editor and access-only 403, Super Admin automatically 200, granted 200, revoked 403), a real failed sign-in, every event type and no admin event, email masking with field-level Content Manager permissions, admin names, the impersonation reason, filters and paging with 400s for bad input, keyset export with the export audit, admin API token audit, anonymise and IP-off at read time, retention at read time and deletion with the user.
* Unit tests for the server model, the service rows and the controller audit; admin model tests for every label, the second lines, URL state and CSV; StrictMode tests for the App users section, the full page and the Sessions panel (with and without the permission).

# [4.21.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.20.0...v4.21.0) (2026-11-25)


### Features

* View as admin, a read-only permission preview with anti-escalation rules ([#42](https://github.com/Schero94/Magic-Sessionmanager/issues/42)) ([687bc32](https://github.com/Schero94/Magic-Sessionmanager/commit/687bc32bd027d961b3c7c1bb3aeddcb184bee3f7))


Release type: minor (`feat`). Additive: one RBAC action (`impersonate.admins`, "View as admin") and two admin routes; no stored data changes.

### Features

* **View as admin (read-only permission preview).** A new row action **View as** in Session Manager › Admin panel (permission **View as admin**, `impersonate.admins`) shows, after a reason and a duration of 15 or 30 minutes, which content types and actions another admin can use, their roles and their other permissions, under a banner "You are viewing as … · read-only · ends in mm:ss · End". It creates no session and no token. Anti-escalation on the server: nobody views themselves, nobody views a Super Admin (Super Admins included), and a non-Super-Admin only views an admin whose effective permissions are a subset of their own, compared with Strapi's permission ceiling rules (a test checks parity with Strapi 5.63's `isPermissionWithinCeiling`). Strapi 5.63 offers no documented way to sign a browser in as another admin, so no admin session is created; README › View as admin explains why.

# [4.20.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.19.1...v4.20.0) (2026-11-25)


### Features

* impersonate app users with a one-time hand-off, restrictions and audit ([#41](https://github.com/Schero94/Magic-Sessionmanager/issues/41)) ([940e6f3](https://github.com/Schero94/Magic-Sessionmanager/commit/940e6f316be961bd69c42734fbd97171245cdbc4))


Release type: minor (`feat`: impersonation of app users). Additive: a new RBAC action, four admin routes, one public Content API route, a new internal content type and a settings key that is off by default. No existing route, response or permission changes.

### Features

* **Impersonate app users.** Admins whose role holds the new permission **Impersonate app users** (Settings › Roles › Plugins › Session Manager › Impersonation; Super Admin holds it automatically) can act as a Users & Permissions user for 15, 30 or 60 minutes to reproduce a problem. **Impersonate…** in the user's Sessions panel in the Content Manager asks for a reason (3 to 255 characters), the duration and whether to email the user, then hands over a short-lived credential once.
* **Short-lived credential only.** In refresh mode (`jwtManagement: 'refresh'`) a Strapi session is created through `strapi.sessionManager('users-permissions')` on its own device id and marked in the session metadata, which Strapi keeps across refresh; in legacy mode a JWT whose `exp` is the end of the impersonation. Both get a Magic session row. The user's password is never touched or shown, and no long-lived token is issued.
* **Frontend hand-off.** With `impersonation.frontendUrl` in the plugin config (https only, origin on `impersonation.allowedFrontendOrigins`), the admin panel posts a one-time code to that URL in a new tab (HTTP POST, never in a URL). The frontend exchanges it at `POST /api/magic-sessionmanager/impersonation/exchange` within 60 seconds; the code is stored as a hash and works once (atomic). Without the setting the token is shown once with a copy button and a warning.
* **What an impersonation cannot do.** A global middleware refuses, with 403 and `details.reason` `impersonation-credentials`, `-account` or `-sessions`: every `/auth/*` route except `POST /auth/refresh` and `GET /auth/sessions` (password change and reset, email confirmation, sign-in, register, providers, logout, ending sessions), `/connect/*`, writes to `/users`, the plugin's own write routes (logout, ending own sessions), the data export (`GET /my-data`), "This wasn't me" links, Magic Link and passwordless sign-in, and GraphQL mutations of that kind. Every response carries `X-Magic-Impersonation: true`.
* **Ending.** Impersonations end at their time (request check plus a sweep every 30 seconds), with **End impersonation** in the dialog, in the Sessions panel, or in the new list **Settings › Session Manager › Impersonation › Active impersonations**, and all at once when the switch is turned off.
* **Switch and security log.** The new **Impersonation** settings tab has **Allow impersonation**, off by default and a protected setting (`settings.update`). `impersonation.started`, `.ended`, `.expired` and `.refused` go to the security log with the real admin as actor, the user as target, the reason and the duration; no code or token. The events stay when the admin's account is deleted.
* **Limits.** Ten starts per admin per ten minutes; ten code exchanges per minute per IP address. Admin API tokens cannot impersonate.

### Migration

* Nothing to do. The feature stays off until a Super Admin turns on **Allow impersonation**. A new table `magic_sessions_impersonations` is created at start-up. To use the frontend hand-off, add `impersonation.frontendUrl` to the plugin config and expose the `X-Magic-Impersonation` header through `strapi::cors` (see README › Impersonation).

## [4.19.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.19.0...v4.19.1) (2026-11-25)


### Bug Fixes

* **admin:** show changed settings with their Settings page labels ([#40](https://github.com/Schero94/Magic-Sessionmanager/issues/40)) ([6d5d197](https://github.com/Schero94/Magic-Sessionmanager/commit/6d5d19778fc10533efbf7e009373ba5b8bb02bdf))


Release type: patch (`fix(admin)`). No API, route or permission change.

### Bug Fixes

* **Changed settings in plain words.** "Settings changed" rows and their details showed raw keys ("maxFailedLogins, lockoutDurationMinutes, adminSignInHistory and 2 more"). They now use the labels of the Configuration page in the admin language, grouped by tab, for example "Login protection: Lock an IP address after, Lock for · Admin activity: Record admin sign-ins". The table names at most three settings; the details list every tab on its own line. Only a key the Configuration page does not know keeps its raw name.

# [4.19.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.18.0...v4.19.0) (2026-11-25)


### Features

* **admin:** show admin activity as tables with event details and a full-page view ([#39](https://github.com/Schero94/Magic-Sessionmanager/issues/39)) ([59d5e5a](https://github.com/Schero94/Magic-Sessionmanager/commit/59d5e5af40e6269d33ddf0f9e921dd440df83588))


Release type: minor (`feat(admin)`: the admin activity lists become tables with event details and a full-page view). No route, permission or request changes; the sign-in list response gains fields and the `event` filter gains `changes`.

### Features

* **Activity lists as tables.** "Recent sign-in activity", the **Sign-in history** tab and the **Activity** tab of the admin details dialog were narrow boxes that left most of the page empty, with the time sometimes on its own line and every badge in the same grey. They are now Strapi Design System tables across the full width: **Time** (relative, with date and time on a second line), **Event**, **Admin**, **IP address and device**, **Session** (Still signed in / Signed out, when and by whom), **Done by** and an eye button. Below about 800 px of list width (740 px in the details dialog) the same fields become stacked rows: badge and time on the first line, the admin on the second, the details on the third.
* **One colour per meaning**, as a badge and an icon (the DS dark theme draws every badge background in the same grey, so the icon carries the colour there too): green signed in, red sign-in failed or locked out, amber signed out by another admin, blue settings changed or log read with an API token, grey own sign-out and retention runs. Red badges use the `danger100` surface (5.4:1 in both themes; the DS danger variant measured 3.9:1 light and 2.6:1 dark).
* **Event details.** Selecting a row, or its eye button, opens the details of the event, like Strapi's own Audit Logs: the exact time with seconds, the full user agent, the event id, the address, place, browser and operating system, and for a sign-out by an admin who did it, from how many browsers and how many sessions ended. Focus returns to the row's eye button; Escape closes only the details when they are open on top of the admin dialog.
* **Security activity page** (`/plugins/magic-sessionmanager/admin-panel/activity`). The card under the admin table is now **Recent security activity** (the latest eight events) with **Show all**, which opens a full page with the same table, filters for event, period and one admin (**Show only events of …** in the details), Strapi's pagination and CSV export. Filters and page are in the URL. It needs the same permissions as the card (Read admin panel sessions and View admin activity).
* **4.17 events are shown.** Settings changes (`settings.updated`, with the changed key names), reads of the log with an admin API token (`security-log.read`) and retention runs (`security-log.retention.purged`, with the number of deleted events) appear on the Security activity page and in Recent security activity (filter **Settings and log access**, also part of **All events**). Counted failed sign-ins of unknown accounts show as one row with "12 attempts within 5 minutes".
* **Labels for the 4.17 and 4.18 events.** App-user events (failed and refused sign-ins, lockouts and their lifting, session limit, sign-out after a password change, new device, impossible travel, "This wasn’t me", personal data export) and future `impersonation.*` and `webhook.*` events have their own label, icon and colour in the event table. The admin lists of this view still return admin events only.
* **API.** `GET /admin-activity/sign-ins` rows also return `userAgent` (as stored, at most 256 characters; admin-only and behind View admin activity like the IP address), `sessionsEnded` (sign-outs by an admin), `session.endedBy` (`{ id, name }` of the admin who ended a sign-in's session, name empty without `admin::users.read`) and `change`, `read` and `purge` for the three log events. `event=changes` lists only those; `event=all` includes them unless `adminId` is set, so one admin's history is unchanged.

### Migration

* Nothing to do. Clients that compare the exact key set of sign-in rows see six new keys. A client that sends `event=all` without `adminId` now also gets the three log events; send `succeeded`, `failed` or `signed-out` to keep sign-in events only.

# [4.18.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.17.0...v4.18.0) (2026-11-25)


### Features

* new-device email with "This wasn't me", impossible travel, signed webhook and GDPR self-service ([#37](https://github.com/Schero94/Magic-Sessionmanager/issues/37)) ([92af596](https://github.com/Schero94/Magic-Sessionmanager/commit/92af5962b647827851a4225d0b135c1fff95dffe))


Release type: minor (`feat`). Additive: one new admin route, three new Content API routes, one new Content API permission, one new private session column and new settings keys; see Migration.

### Added

* **New-device email with "This wasn't me"** (Alerts › Security emails › Sign-in from a new device, `alertOnNewDevice`, off by default). A device is the browser family, operating system family and device type from the User-Agent, plus the `deviceId` the app may send at sign-in; the plugin stores only `deviceKey`, an HMAC-SHA256 of these with a key derived from `SESSION_ENCRYPTION_KEY` (new private session column). No fingerprinting, no cookie. New = not seen in the user's last 50 sessions; the first sign-in is never new. Event `user.sign-in.new-device`.
* **"This wasn't me" link** in the new-device and impossible-travel emails: `GET /api/magic-sessionmanager/not-me?token=` shows a confirmation page only (mail scanners cannot end sessions); `POST /api/magic-sessionmanager/not-me` (`token`, `scope=session|all`, form or JSON) ends that session or every session of the user. The token is signed (HMAC-SHA256, purpose key), expires after 72 hours and works once across all processes; both routes are public on purpose and rate-limited per address (30 and 10 per minute). Event `user.not-me`. The link is built from `server.url` (no link without an absolute http(s) URL).
* **Impossible travel** (Login protection › Impossible travel, `impossibleTravelEnabled`, off by default): distance between the locations of this and the previous sign-in divided by the time between them; flagged above `impossibleTravelSpeedKmh` (1000) over at least `impossibleTravelMinDistanceKm` (500). Needs a location database with cities; while on, session locations are stored rounded to 0.1 degree. Action `alert` (default: event `user.sign-in.impossible-travel`, optional email `alertOnImpossibleTravel`, webhook) or `reauthenticate` (every session of the user ends; the sign-in gets `401` with `details.code: "REAUTHENTICATION_REQUIRED"` and no token).
* **Signed webhook** (Alerts › Signed webhook, off by default): POST JSON `{ id, event, createdAt, data }` to your https endpoint with `X-Magic-Sessionmanager-Signature: t=<unix>,v1=<HMAC-SHA256 of "t.body">`, `X-Magic-Sessionmanager-Event` and `X-Magic-Sessionmanager-Delivery`. SSRF guard: https only, no credentials in the URL, every resolved address must be public (no loopback, private, link-local incl. 169.254.169.254, CGNAT, multicast, reserved, documentation, unique-local IPv6), the connection is pinned to the checked address, redirects are not followed, 5-second timeout, at most 64 KB of the answer read. Retries after 2 and 10 seconds for network errors, timeouts, 429 and 5xx. The URL and the secret are write-only: the admin API returns only `hasGenericWebhook` / `hasGenericWebhookSecret`, the secret is stored encrypted; a PUT without the fields keeps them. **Send test** (`POST /magic-sessionmanager/webhook/test`) reports a safe result code.
* **Events to send** (`webhookEvents`): one selection for Discord, Slack and the signed webhook: every successful sign-in, suspicious, new country, new device, impossible travel, failed, refused, lockout, lock lifted, session limit, password change, "This wasn't me".
* **Own-data export** (GDPR Art. 15): `GET /api/magic-sessionmanager/my-data` (signed-in user, own data only, 3 per hour) returns the user's sessions and security events as a JSON download, without tokens, hashes, device keys or native ids. The Authenticated role gets the new permission `self-service.exportOwnData` once (installations at permission version 2 get only this action). Event `user.data.exported`.
* **Shorten IP addresses of sessions** (Data and retention › Privacy, `sessionIpAnonymize`, off by default): new sessions store 203.0.113.0 instead of 203.0.113.42 (IPv6 /48).
* **Retention presets** (Data and retention): Minimal (sessions 7 days, events 30), Standard (90/90), Extended (365/365); the security log part needs "View admin activity" and "Change protected settings".
* The signed webhook, the event selection, impossible travel and **Shorten IP addresses of sessions** are **protected settings** (`settings.update`), like the Discord and Slack webhooks; **Send test** (`POST /magic-sessionmanager/webhook/test`) needs the same permission. The new-device and impossible-travel email switches stay with plugin access, like the other alert emails. The signed webhook URL is returned only as `hasGenericWebhook` with `genericWebhookHint` (scheme and host), the secret only as `hasGenericWebhookSecret`.
* README: "What is recorded" fact sheet for data protection and works councils, webhook verification snippet, the not-me and export routes.

### Migration

* `X-Session-Terminated-Reason` keeps its five values: sessions ended by the session limit, "This wasn't me" or "Require a new sign-in" report `manual`, by a password change `logout`.
* **Discord and Slack no longer post every sign-in by default.** New installations send only the selected events (default: suspicious, new country, new device, impossible travel, lockout, "This wasn't me"). An installation upgraded from 4.16 or earlier keeps posting every sign-in (`webhookEvents` is stored once as `login.success`, `login.suspicious`, `login.new_location`) until an administrator changes **Events to send**.
* The session table gets a private `deviceKey` column (Strapi adds it on start). Sessions from before the upgrade have none and are compared by browser and system family.
* Content API permission version 3: the Authenticated role gets `self-service.exportOwnData` once; actions an administrator removed stay removed.

### Tests

* `tests/isolated-signals-http.test.js` (real Strapi): new-device email and link, not-me GET/POST (single use, tampered token, scope all, German page), impossible travel (alert with email, re-sign-in), write-only webhook URL and secret, test send refused for 127.0.0.1 and 169.254.169.254, RBAC, event selection, own-data export (no token material, rate limit), permission grant, shortened IPs. CI runs it on SQLite and PostgreSQL in both JWT modes and on the 5.50 floor.
* Unit tests for the SSRF guard (incl. IPv4-mapped forms), signatures and their verification, pinned delivery, retries, the not-me token (tamper, expiry, parallel single use), device keys, travel maths and detection settings; rendered tests for the event checklist and the signed webhook card.

# [4.17.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.16.1...v4.17.0) (2026-11-25)


### Features

* account and IP lockout with unlock, session limits, sign-out on password change and per-role rules ([#35](https://github.com/Schero94/Magic-Sessionmanager/issues/35)) ([faeac7c](https://github.com/Schero94/Magic-Sessionmanager/commit/faeac7cc1a299043c3b9d6c03c54cfec96f9fa43))


Release type: minor (`feat`). Additive: three new admin routes, one new permission and new settings keys; no existing route, response or setting changes meaning. One default differs between new and existing installations (see Migration).

### Added

* **Account lockout** next to the IP lockout (Configuration › Login protection › Failed sign-ins): **Lock an account after** N failed sign-ins for one account from any address (0 = off, the default). Counted by a SHA-256 hash of the lower-cased identifier; the typed identifier is never stored. An unknown account is locked and answered exactly like an existing one.
* **Configurable window and lock duration** (`lockoutWindowMinutes` 1-1440, `lockoutDurationMinutes` 1-10080; both default 15, as before). `Retry-After` follows the lock. When a lock ends, the failures that caused it no longer count.
* **Trusted addresses** (`lockoutTrustedAddresses`, up to 100 IPs or CIDR ranges, IPv4 and IPv6): never locked by IP; their accounts can still be locked.
* **Locked now** card with **Unlock**: lists locked IP addresses (as the security log stores IPs: full, shortened or hidden) and locked accounts with their user. Seeing it needs plugin access; **Unlock** needs the new permission **Unlock locked sign-ins** (`plugin::magic-sessionmanager.lockouts.unlock`, Super Admin only at first). Every unlock is recorded with the admin who did it. Admin routes `GET /lockouts`, `POST /lockouts/unlock` (`{ id }`, write rate limit) and `GET /roles`.
* **Lockout email** (`lockoutNotifyUser`, off by default): the account owner gets the new **Account locked** template (editable under Alerts › Email templates) through Strapi's email plugin, so Magic Mail delivers it when installed.
* **Security log events for app users** (switch **Record failed and refused sign-ins**, `recordUserSignInEvents`, on by default): `user.sign-in.failed`, `user.sign-in.refused` (`meta.reason`: lockout, too-many-attempts, session-limit, country, risk, location-unavailable), `user.lockout`, plus `user.lockout.lifted` (actor = admin), `user.session.limit` and `user.password-change.ended-others`. A client that keeps hitting a lock is logged once per minute; sign-ins naming an account that does not exist are aggregated to one event per anonymised address per 5 minutes (`meta.unknownAccount`), and no typed identifier or title is stored. Deleting a user deletes their events.
* The new policy settings are **protected settings**: changing them needs **Change protected settings** (`settings.update`, from 4.16.1) as well as plugin access; roles without it see them read-only and can still save the rest of the form.
* **Concurrent session limit** (Sessions › Concurrent sessions, `maxSessionsPerUser`, 0 = off by default): **End the oldest session** (default) or **Refuse the new sign-in**. A refused sign-in answers `403` with `error.details.code: "SESSION_LIMIT_REACHED"` and `details.limit`; no token or refresh cookie leaves the server and the new session is ended. Idle and over-age sessions do not count. Applied in one cluster-wide critical section per user.
* **End other sessions after a password change** (`endOtherSessionsOnPasswordChange`) for `POST /auth/change-password` in both JWT modes; the session that made the change stays. A failure fails closed (503) like the password reset.
* **Different rules for some roles** (Sessions › Roles, collapsed): per Users & Permissions role an own session limit, inactivity timeout and account lockout threshold (`roleRules`, up to 50). The token check and the idle check apply the role's timeout; the overview still classifies "idle" by the general timeout.

### Changed

* The IP lockout settings are labelled "Lock an IP address after" and the Login protection intro no longer says refused sign-ins are not recorded.
* With a role rule for the inactivity timeout, the idle check uses the Document Service path even when "Direct SQL" is selected (it needs each session's role).

### Migration

* **Existing installations keep their behaviour.** On the first start of this version, an installation that ran an earlier version gets `endOtherSessionsOnPasswordChange: false` stored once, so a password change keeps the other sessions as before. New installations end them by default. Turn it on under Sessions › Password change.
* Every other new setting is off or keeps the earlier value: IP lockout 5 failures / 15 minutes / 15 minutes, no account lockout, no session limit, no role rules. Failed and refused app-user sign-ins are now written to the security log; turn off **Record failed and refused sign-ins** to keep the previous behaviour.
* A custom `coordination.counterStore` receives a third `block(key, untilMs, { windowStart })` argument; a store that ignores it keeps working, but a client may get "Too many login attempts at once" until the counting window ends after a lock.
* `X-Session-Terminated-Reason` keeps its five values: sessions ended by the session limit report `manual`, by a password change `logout`.

### Tests

* `tests/isolated-policies-http.test.js` boots Strapi from this checkout and covers IP and account lockout across addresses, trusted addresses, Retry-After, the lock email (fake email plugin), Locked now with RBAC (401/403/200), Unlock with the actor in the log, the recording switch, session limit (end oldest, refuse with 403 and no tokens), per-role limit and idle timeout, ending other sessions after a password change and the switch, and event deletion with the user. CI runs it on SQLite and PostgreSQL in legacy and refresh mode, and on the Strapi 5.50 floor.
* The multi-process check (8 processes, SQLite and PostgreSQL) now drives the real lockout engine: exact per-IP and per-account limits across processes, one shared lock list and a cluster-wide unlock.
* Unit tests for the policy settings, the lockout engine, upgrade defaults, the session limit and the lock email; StrictMode tests for the Locked now card (states, RBAC, keyboard, unlock round trip) and the role rules editor.

## [4.16.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.16.0...v4.16.1) (2026-11-25)


### Bug Fixes

* harden admin tracking (geo opt-in, failed sign-in flood, title and email exposure, protected settings, webhook secrets, proxy IP, hidden types) ([#38](https://github.com/Schero94/Magic-Sessionmanager/issues/38)) ([22b6705](https://github.com/Schero94/Magic-Sessionmanager/commit/22b670531a77bdefcbf1654c137d112e8eb3dd98))


Release type: minor (`fix` commits for the security review of admin tracking, one `feat` for the new permission **Change protected settings**). Routes, paths and request bodies stay the same; the response and permission changes below close the review findings and are listed with what to do.

### Security

* **F1, location lookup of admin addresses.** With the default settings, 4.15 and 4.16 sent the full IP address of every admin sign-in, failed attempt and lockout to ipapi.co. The security log now looks up locations only when **Look up the location of security events** (`securityLogGeoLookup`, new, **off** by default) is on, then only the anonymised address (/24, /48), and only in the local GeoIP database unless `ipapi` is chosen explicitly as provider (no fallback from `auto` to ipapi.co). Special-purpose addresses are recognised with `net.BlockList` against the IANA registries (IPv4 and IPv6: private, loopback, link-local, CGNAT, documentation including `2001:db8::/32` and `3fff::/20`, benchmarking, multicast, reserved), so they are never looked up for sessions either. Changing the location lookup settings needs the new permission.
* **F2, failed sign-in floods.** Failed sign-ins of unknown accounts are counted per anonymised address and 5 minutes into one row (`meta.count`; the API adds `attempts` to sign-in rows). Each address stores at most 30 failed-sign-in and lockout rows per hour, further attempts are counted. When the queue is full, failed sign-ins are dropped first, then Content Manager views, then other activity, with a log line per family. User agents are cut to 256 characters (was 500).
* **F3, entry titles.** Content Manager activity no longer stores the entry title (nor keeps the entry in the queue: only type, document id and locale). Lists and exports resolve titles when they are read, with the reader's own Content Manager permissions (type, conditions, field-level for the main field); deleted entries have none. A one-time, idempotent start-up migration removes `meta.title` from stored events.
* **F4, admin identities.** `GET /admin-sessions/admins` and `…/admins/:adminId/sessions` return names and emails only to callers who also hold `admin::users.read`, and role names only with `admin::users.read` or `admin::roles.read`; otherwise they are empty and `search` matches the admin id only. The same applies to admin names in the sign-in history and activity. `meta.identity` says what was visible. Your own row is always complete.
* **F5, settings changes.** New permission `plugin::magic-sessionmanager.settings.update` ("Change protected settings", Super Admin by default) for location lookup, webhooks and the security log settings. Every settings change records an always-on `settings.updated` event with the admin and the changed key names (never values); every retention run that deletes events records `security-log.retention.purged` with the counts. The security log retention is at least 7 days.
* **F6, webhook URLs.** `GET /settings` and the `PUT` response no longer contain `discordWebhookUrl` / `slackWebhookUrl`, but `hasDiscordWebhook`, `hasSlackWebhook` and a hint without the secret part (`https://discord.com/…`). A `PUT` without the URL keeps it, an empty string removes it. The Configuration page shows **Saved** with **Replace** and **Remove**.
* **F7, spoofable client IP.** Start-up warns when `server.proxy.koa` is on and `server.proxy.maxIpsCount` is unset or 0. When the client IP and the TCP peer differ, the log also keeps the anonymised peer in `meta.socketIp`.
* **F8, internal tables.** The Content Manager admin API answers 404 for the plugin's content types (also for roles granted `explorer.*` on them), and GraphQL Shadow CRUD is turned off for them when `@strapi/plugin-graphql` is installed.
* **Hardening.** A sign-out deletes the browser's Strapi session records once more about a second later (a racing token renewal cannot leave a record behind). The admin session list returns an opaque handle as `id` instead of Strapi's `sessionId` (a claim of the admin access token); sign-out accepts the handle and still a raw session id. CSV exports also neutralise formulas after leading zero-width or other invisible characters and full-width `＝ ＋ － ＠`. Reads of the sign-in history and activity with an admin API token record `security-log.read` (once per token and list per 5 minutes).

### Migration

* **Roles that changed settings with `access` only** keep saving the Configuration page and every unprotected setting. To let such a role change location lookup, webhooks or (with **View admin activity**) the security log settings, grant **Change protected settings** in Settings › Administration Panel › Roles › Plugins › Session Manager › Settings. API clients get 403 with `error.details.reason: "settings-update-permission"` until then. This keeps every unprotected setting API-stable; requiring the new permission for every key would have locked existing roles out of the whole page.
* **Roles with "View admin activity" that changed the security log settings** also need **Change protected settings** now.
* **Roles with "Read admin panel sessions" or "View admin activity"** that should keep seeing admin names, emails and roles need Strapi's **Read** on Users (`admin::users.read`), or **Read** on Roles for role names only.
* **Scripts reading webhook URLs from `GET /settings`** must keep them elsewhere; use `hasDiscordWebhook` / `hasSlackWebhook` to check whether one is stored. Scripts that send the whole `GET` response back keep the stored URLs (the keys are no longer in it).
* **Location of admin sign-ins**: to keep seeing country and city, turn on **Look up the location of security events** and provide a local GeoIP database (or choose `ipapi` explicitly).
* **Security log retention below 7 days** (possible in 4.15 and 4.16) is raised to 7 at the first start, with a log line.
* **Stored entry titles** are removed from `meta` at the first start (bounded batches; the daily retention job finishes large logs). Nothing to do.
* **Behind a proxy**, set `server.proxy.maxIpsCount` if the new start-up warning appears.

### Tests

* Real-HTTP suite `tests/isolated-admin-activity-http.test.js` covers every finding on Strapi (SQLite and, new in CI, PostgreSQL): title resolution with and without Content Manager rights and field-level permissions, the title migration, a 150-email flood, identity masking and id-only search, opaque session handles, protected settings, the `settings.updated` and retention events, the retention minimum and its migration, webhook masking, and 404 for the Content Manager routes of the plugin types.
* Unit tests for the queue drop order, aggregation and per-address cap, opt-in location lookup (no ipapi.co request with the defaults), special-purpose ranges, the proxy warning, the Content Manager guard, GraphQL Shadow CRUD, the migrations, the repeated sign-out, token-read auditing and CSV escaping; a StrictMode render test for the webhook field and the read-only protected controls.

# [4.16.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.15.0...v4.16.0) (2026-11-24)


### Features

* admin sign-in history with IP, Content Manager activity and a security event log ([#34](https://github.com/Schero94/Magic-Sessionmanager/issues/34)) ([ca53128](https://github.com/Schero94/Magic-Sessionmanager/commit/ca53128efb31b9293d9c45ddcb03ac041242ca56))


Release type: minor (`feat`). Additive: a new content type, four new GET routes, one new permission and new settings keys; no existing route, response or setting changes.

### Added

* **Security log** (`plugin::magic-sessionmanager.security-event`, table `magic_sessions_security_events`, hidden from the Content Manager and the Content-Type Builder). One row per event with `actorType`/`actorId`, `targetType`/`targetId`, `event`, `ip`, `userAgent`, `geo`, a bounded `meta` (at most 16 plain values, 2 KB) and `createdAt`, indexed on actor, target, event and time. Event names are an extendable registry (`admin.sign-in`, `admin.sign-in.failed`, `admin.lockout`, `admin.sign-out`, `admin.session.revoked`, `admin.content.*`), so later app-user events can use the same log.
* **Admin sign-in history** (on by default): every admin sign-in (local and SSO, from Strapi's `admin.auth.success` event), failed attempt with Strapi's reason (`admin.auth.error`; linked to an admin only when the typed email belongs to one, the typed email itself is never stored), lockout (Strapi's login rate limit, 429), sign-out (`admin.logout`), first sign-in after registration and after a password reset, and every **Sign out** / **Sign out everywhere** in this plugin with the admin who did it. Stored with IP address (`ctx.request.ip`), user agent and, when IP location lookup is on, country and city.
* **Content Manager activity** (off by default): which entries each admin opened, created, edited, published, unpublished, discarded, duplicated or deleted, with content type, document id, locale and title. Opening the same entry again within 10 minutes is one event; list views and polling are not recorded.
* **Admin panel view:** the admin details dialog has the tabs **Sessions**, **Sign-in history** and **Activity**, with filters (event or action, content type, period), **Show more** and **Export CSV**. A **Recent sign-in activity** card under the table lists the latest five events of all admins. Shown to roles with the new permission **View admin activity** (`plugin::magic-sessionmanager.admin-activity.read`); only Super Admin has it at first.
* **Configuration › Admin activity** (with the same permission): Record admin sign-ins, Record Content Manager activity (with a note on informing employees and the works council), Store IP addresses, Anonymise the last part of IP addresses (IPv4 /24, IPv6 /48) and Keep security events for (1-730 days, default 90). IP storage, anonymisation and retention apply to the whole log.
* Admin routes `GET /admin-activity/sign-ins`, `/admin-activity/sign-ins/export`, `/admin-activity/content`, `/admin-activity/content/export` (need `access`, `admin-sessions.read` and `admin-activity.read`; read rate limit). `GET /admin-sessions/admins` adds `meta.recording`.
* A daily retention job (`strapi.cron`, one process per cluster) deletes older events; deleting an admin account deletes that admin's events.
* README: how events are captured, the reverse-proxy setup for correct client IPs (`server.proxy.koa`, `maxIpsCount`, `ipHeader`), the privacy defaults and legal notes (GDPR, German works council; information, not legal advice), and a latency bench (`scripts/bench-admin-activity.cjs`): no measurable difference with recording on.

### Changed

* The "How signing out works" note no longer says that admin sessions record no IP address; it says what the sign-in history records with the current settings.

### Fixed

* Enter and Space on the row buttons of the Admin panel table (View sessions, Sign out everywhere) did nothing: the Design System grid table handled the keys. They now open the dialog and the confirmation, as in the App users table.
* A settings load that started before a settings change could cache the old values in that process until the next revision check (up to 2 seconds).

### Migration

* Nothing to do. Strapi creates the new table and indexes on the first start. Admin sign-ins are recorded from then on (with IP addresses); to keep the previous behaviour, turn off **Record admin sign-ins** in Configuration › Admin activity. Behind a reverse proxy set `server.proxy.koa: true` and `maxIpsCount`, otherwise the proxy's address is stored.

### Tests

* `tests/isolated-admin-activity-http.test.js` boots Strapi from this checkout and covers sign-in, failed sign-in, lockout, sign-out and sign-out by another admin, session states, IP with and without a trusted proxy (`ADMIN_ACTIVITY_PROXY=1`), view de-duplication, every write action, RBAC (401/403/200), settings permission and validation, anonymisation, switches off, retention and deletion with the admin. CI runs it in both proxy modes and on the Strapi 5.50 floor.
* Unit tests for the event model, the queue and flush, IP anonymisation, bounded meta and the settings cache race; StrictMode tests for the new dialog tabs, recent list and settings tab; a keyboard test for the table row buttons.

# [4.15.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.14.3...v4.15.0) (2026-11-24)


### Features

* honest risk data and VPN, proxy, Tor and hosting detection with local MaxMind databases ([#33](https://github.com/Schero94/Magic-Sessionmanager/issues/33)) ([80e1e7e](https://github.com/Schero94/Magic-Sessionmanager/commit/80e1e7e988f048b4716dfd0dc8487cef4cec37cd))


Release type: minor (`feat` for the new risk data source, `fix` for the honest UI). No breaking change for the HTTP API or stored settings; see the upgrade note for `securityScore: null`.

### Added

* **Real risk data from a local MaxMind database.** Configuration › Location data › **Risk data (VPN, proxy, Tor)** downloads, with the existing MaxMind credentials, either the **GeoIP2 Anonymous IP** database (paid: VPN, public and residential proxies, Tor exit nodes, hosting providers) or the free **GeoLite2 ASN** database, used as a clearly labelled **heuristic** for large hosting and cloud networks only. Lookups are local through the installed `@maxmind/geoip2-node` (`anonymousIP()`, `asn()`); no IP address leaves the server and the license key never reaches the browser.
* With a risk source, "Reject suspicious sign-ins" refuses Tor exit nodes (`tor_exit_node`), VPNs and proxies, and scores below 50; hosting networks raise the suspicious-sign-in email and `login.suspicious` but are never refused. The VPN or proxy email fires for VPNs and proxies. Risk data is evaluated even when the location lookup itself failed.
* Lookup results add `isTor`, `isHosting`, `isAnonymous`, `isPublicProxy`, `isResidentialProxy` and `riskSource`; the existing names (`isVpn`, `isProxy`, `isThreat`, `securityScore`, `riskLevel`) keep their meaning. With the ASN database, `asn` and `org` are filled when the location provider gave none.
* `GET /magic-sessionmanager/geoip/status` reports `risk` (`available`, `source`, and per database `editionId`, `exists`, `usable`, `fromEnvironment`, `metadata`). `POST /magic-sessionmanager/geoip/update` accepts `database: 'location' | 'anonymous-ip' | 'asn'` (default `location`, anything else 400). A 401 or 403 from MaxMind answers 502 with "MaxMind refused the download. Check the credentials and that your account includes this database."
* The CLI updater accepts `MAXMIND_EDITION_ID=GeoIP2-Anonymous-IP` and `GeoLite2-ASN`; risk databases always go to their own file in `data/magic-sessionmanager/geoip/` and cannot be selected as the location database. New environment variables `MAGIC_SESSIONMANAGER_ANONYMOUS_IP_DATABASE` and `MAGIC_SESSIONMANAGER_ASN_DATABASE` point at existing files instead.
* Session details show "Hosting network" for live lookups, "Not available" for VPN and proxy when only the ASN heuristic answered, and a note on heuristic scores.
* MaxMind database readers watch their file without keeping the Node.js process alive.

### Fixed

* **Suspicious sign-in detection was never active, and the admin and README said it was.** The plugin read VPN, proxy and threat flags from a `threat` object that ipapi.co does not send ([ipapi.co API](https://ipapi.co/api/) documents no such field), and it scored every local GeoLite2 result 100. So every flag was `false` and every score 100: "Reject suspicious sign-ins", the suspicious-sign-in email, the VPN or proxy email and the `login.suspicious` team notification could never fire. The dead parsing is removed. ipapi.co and GeoLite2 still provide location data; they no longer pretend to provide risk data.
* Without a risk data source, lookups report no risk data: the flags stay `false` (same field names), `securityScore` is `null` instead of a fake 100 (or 50 for failed and disabled lookups), `riskLevel` is `'Unknown'` and the new field `riskSource` is `null`. New sessions store `securityScore: null`; a session's `geoLocation` stores `riskSource` when risk data existed.
* Risk rules and alerts run only on results with a `riskSource`. Flags without one never refuse a sign-in, never send the suspicious-sign-in or VPN or proxy email, and never turn a team notification into `login.suspicious`.
* **Admin, Configuration:** while no risk data source is set up, "Reject suspicious sign-ins", "Security scoring" and the email types "Suspicious sign-in" and "VPN or proxy" are shown off and disabled with "Needs a risk data source" and a link to Location data. Login protection shows a "No risk data source" notice; Alerts says that `login.suspicious` is never sent. The hints no longer claim ipapi.co detects VPNs or that local results score 100.
* **Admin, Session details:** without risk data, one "Not available" row with "Set up risk data" replaces the security score, VPN and proxy rows. Sessions recorded before this release show "Not available", because their stored 100 was never a real check.
* Discord and Slack messages list risk findings only when the sign-in had risk data, and now also name Tor and hosting networks. The `{{reason.securityScore}}` email variable renders `N/A` instead of `0` when there is no score.
* README: the features table, Session details, the settings table, Location data, Login protection and Alerts describe what needs a risk data source; a new "Risk data (VPN, proxy, Tor)" section explains the previous behaviour.

* **A custom "Database file name" was never found.** The reader resolved `geoIpDatabasePath` (for example `GeoLite2-Country.mmdb`) against the Strapi folder, while the admin and CLI downloads write it to `data/magic-sessionmanager/geoip/`. A file name is now read from that folder first; a file in the Strapi folder is still found for older setups, and absolute paths are unchanged. The settings API keeps refusing `..` and folder names with a field error on `geoIpDatabasePath`.

### Upgrade note

* Saved settings are kept as they are. A risk switch that was on stays stored, has no effect while no risk data source exists, and applies again once one is set up. The admin says "Saved as on. It takes effect once a risk data source is set up."
* Nothing changes until you add a risk database. **Check your switches before you download one:** a "Reject suspicious sign-ins" saved as on starts refusing VPN, proxy and Tor sign-ins as soon as the database is present, and the suspicious-sign-in and VPN or proxy emails (on by default once "Send security emails" is on) start to be sent.
* One rule keeps its previous behaviour: with `geoLookupFailureMode: 'auto'` and "Reject suspicious sign-ins" saved as on, a sign-in whose location cannot be determined is still rejected. Choose **Allow sign-in** under Login protection › Advanced › "If the location cannot be determined" to change that.
* Code that reads `securityScore` must accept `null`. Code that relied on `securityScore: 100` for local results, or on `isVpn`/`isProxy` from ipapi.co, never received real data; check `riskSource` instead.
* Stored sessions are not rewritten. Their old scores of 100 stay in the database; the admin ignores them because they carry no `riskSource`.

### Tests

* `tests/geolocation-database-path.test.js` (regression, fails before the fix): a custom file name is read from the GeoIP folder, the Strapi-folder fallback and absolute paths still work, a missing file is reported for the GeoIP folder, and `..` or folder names are refused with a `geoIpDatabasePath` field error.
* `tests/risk-databases.test.js` reads synthetic MMDB fixtures (written by `tests/helpers/mmdb-writer.js`; no MaxMind data is shipped) with the real `@maxmind/geoip2-node` reader: VPN, Tor, hosting, public and residential proxy and a clean address; the ASN heuristic; both databases; a wrong database type; the status report; and full sign-ins where the reject rule, the VPN and suspicious emails (through the real notification service) and the `login.suspicious` Discord post actually fire. Also the download routing, the fixed refusal message and that a location setting cannot select a risk file.
* `tests/risk-honesty.test.js`: ipapi.co answers (even with a made-up `threat` object), failed and private lookups carry no score; without a source nothing is suspicious, no risk email or `login.suspicious` webhook is sent, and the new-country alert still works.
* `tests/admin/risk-honesty.test.jsx` renders the Configuration page and the session details: without a source the risk controls are off, disabled and explained, saved values are kept and nothing is saved; with a source they are live.
* `tests/geo-firewall.test.js`: flags without a source refuse nothing; the saved reject switch keeps the Automatic fail-closed rule.

## [4.14.3](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.14.2...v4.14.3) (2026-11-24)


### Bug Fixes

* **admin:** space row actions like Strapi's own tables ([#32](https://github.com/Schero94/Magic-Sessionmanager/issues/32)) ([1c5cadc](https://github.com/Schero94/Magic-Sessionmanager/commit/1c5cadcc3d1f71c689b0ebc5741442744c33efe0))


### Fixed

* **Row actions are spaced like Strapi's own tables.** In the Admin panel table the "View sessions" (eye) and red "Sign out everywhere" buttons, and in the App users table the "View details", "End session" and "More actions" buttons, were joined into one segmented `IconButtonGroup` and looked stuck together. They are separate actions, so they now sit 4 px apart in a right-aligned `Flex` (`gap={1}`), the layout Strapi uses in Settings > Webhooks and Settings > Users. Every other action group of the plugin already used a gap and is unchanged.

### Tests

* `npm run test:admin`: the row actions of both tables render as a flex row with a 4 px gap (fails with the old `IconButtonGroup`).

## [4.14.2](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.14.1...v4.14.2) (2026-11-18)


### Bug Fixes

* **admin:** keep loads working when a component mounts again ([#24](https://github.com/Schero94/Magic-Sessionmanager/issues/24)) ([4a18a47](https://github.com/Schero94/Magic-Sessionmanager/commit/4a18a473c21aeb4ae0a5671f55456ce2b0abefcc))


### Fixed

* The Online users widget, the Analytics page and the Configuration page no longer show "could not be loaded" after the component is mounted a second time. `useFetchClient` aborts the requests of an unmounted component; the widget and the Analytics page then skipped their next load because the aborted one still counted as running, and the Configuration page set the error of the aborted load after the next load had started. React StrictMode mounts every component twice in development, and React 19 and a future StrictMode admin do the same. Each load now belongs to one mount: an aborted or outdated load sets no state.

### Tests

* `npm run test:admin`: StrictMode tests for every admin entry point (no duplicate requests, no leaked timers, listeners, connections or observers after unmount, no console errors or warnings), also run against React 19 in an informational CI job.

## [4.14.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.14.0...v4.14.1) (2026-11-18)


### Bug Fixes

* set the Strapi peer floor to 5.50.0, the first version the plugin works on ([#23](https://github.com/Schero94/Magic-Sessionmanager/issues/23)) ([a9f522f](https://github.com/Schero94/Magic-Sessionmanager/commit/a9f522fc1b4fc694b6d1cfdf3c682db25c6ee363))


Release type: patch (`fix`). This corrects an untested compatibility claim; it is not a breaking change, because the plugin never worked fully on the Strapi versions now excluded.

### Fixed

* **Strapi peer floor corrected from `^5.0.0` to `^5.50.0`** (`@strapi/strapi` and `@strapi/plugin-users-permissions`). The old range was never tested. Strapi 5.50.0 added the session-manager methods the plugin calls (`listSessions`, `revokeSessionById`) and the `metadata` column of `admin::session` ([strapi/strapi#26628](https://github.com/strapi/strapi/pull/26628)). Measured with the real-HTTP suites on isolated hosts: on 5.24.0, 5.30.0, 5.40.0, 5.45.0 and 5.49.0, sign-in with `jwtManagement: 'refresh'` fails closed with 503, session list and revoke routes fail, and the Admin panel sessions routes return 500 in both JWT modes; 5.0.4 and 5.23.6 have no session manager or `admin::session` at all; 5.0.0 to 5.0.3 declare Node.js 20 or older, outside this plugin's `engines`. On 5.50.0 and 5.62.0 every suite passes.
* The plugin logs one clear error at start-up on Strapi older than 5.50.0 (`Strapi 5.x.y is not supported: Magic Session Manager requires Strapi 5.50.0 or later …`) instead of failing later on single requests.
* README badge, Compatibility table and project site now say Strapi 5.50+.

### Upgrade note

* Strapi 5.50.0 or later: nothing to do.
* Strapi older than 5.50.0: upgrade Strapi first (`npx @strapi/upgrade minor`), rebuild the admin and restart. npm 7+ refuses to install this release next to an older Strapi because of the peer range; until you upgrade Strapi, stay on your current plugin version.

### Tests

* New CI job `strapi-floor` installs Strapi 5.50.0 and Users & Permissions 5.50.0 into a separate directory and runs the HTTP access suite (legacy, refresh, fallback logout), the admin panel sessions suite and the native session capture suite against it.
* `tests/strapi-version-floor.test.js` checks the floor constant, the start-up error, that the peers and the CI job name the same floor.
* The native capture suite's provider-callback case now also sends the provider token in the query string, which Strapi 5.50 reads (5.62 reads the grant session), so it runs on both versions.

# [4.14.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.13.1...v4.14.0) (2026-11-18)


### Features

* see and sign out Strapi admin panel sessions ([#22](https://github.com/Schero94/Magic-Sessionmanager/issues/22)) ([a088b03](https://github.com/Schero94/Magic-Sessionmanager/commit/a088b039968c6679676e0df9cb0d34fc440b047b))


Release type: minor (`feat`), no breaking change. Existing routes, responses, numbers, widgets, settings and Content API features are unchanged. No migration needed.

### Added

* **Admin panel sessions.** A new **Admin panel** view on the Session Manager page (`/admin/plugins/magic-sessionmanager/admin-panel`), next to the app-user dashboard, shows who can use the Strapi admin panel and who is signed in: every admin with roles, status (Signed in, Not signed in, Deactivated, Invited), last activity and the signed-in browsers (Strapi's device label, signed in, last active, latest end, "This browser", "Remember me"). Search, a sign-in status filter and pagination run on the server. All five languages.
* **Sign admins out.** **Sign out** (one browser) and **Sign out everywhere**, each confirmed. Strapi 5.62 checks the admin session on every admin request, so the admin is signed out on their next click and lands on the login page; there is no waiting for the access token to expire. The plugin deletes every Strapi session record of the browser, so older access tokens of rotated records stop working too. Signing yourself out of the current browser shows a warning. **Manage in Settings** links to Strapi's Settings › Users to deactivate an account.
* Admin routes `GET /magic-sessionmanager/admin-sessions/admins`, `GET /magic-sessionmanager/admin-sessions/admins/:adminId/sessions`, `POST /magic-sessionmanager/admin-sessions/admins/:adminId/sessions/:sessionId/sign-out` and `POST /magic-sessionmanager/admin-sessions/admins/:adminId/sign-out-everywhere` (contracts in the README).
* RBAC actions `plugin::magic-sessionmanager.admin-sessions.read` ("Read admin panel sessions") and `plugin::magic-sessionmanager.admin-sessions.revoke` ("Sign out admins"), granted to Super Admin only by default.

### Security

* Sign-outs need a signed-in administrator (admin API tokens get 403), are limited to 10 per minute per admin, and write one info log line with admin ids and counts only (`[magic-sessionmanager] Admin sign-out: actor=… target=… scope=one|all ended=…`), plus the Strapi event `magic-sessionmanager.admin-sessions.signed-out`.
* An admin without the Super Admin role cannot sign out a Super Admin (403 `super-admin-protected`), so the last active Super Admin can never be signed out by someone else.
* A session id that is not a live session of the given admin answers 404, like an unknown id. Responses never contain tokens, device ids or password fields. The plugin stores nothing about admins; Strapi records no IP address for admin sessions.

### Changed

* Admin session rows (`origin = 'admin'`) stay out of every app-user number; regression tests now cover the dashboard statistics, the untracked-session count and the widget totals with admin sessions present.

### Tests

* Real-HTTP suite `tests/isolated-admin-sessions-http.test.js` on SQLite and PostgreSQL: admins sign in through `POST /admin/login`; listing, sign-out of one browser and everywhere, self sign-out, Super Admin guard, RBAC denials, rate limit, rejected next request and refresh. New CI job runs it, plus the existing HTTP access suite in both JWT modes, against the Strapi 5.62 devDependencies (`@strapi/plugin-users-permissions` is now a devDependency).

## [4.13.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.13.0...v4.13.1) (2026-11-17)


### Bug Fixes

* **readme:** make images and links work on the Strapi marketplace ([#18](https://github.com/Schero94/Magic-Sessionmanager/issues/18)) ([825507a](https://github.com/Schero94/Magic-Sessionmanager/commit/825507a74d3a87761495462561339895414d00be))


### Fixed

* README screenshots and links now work on the Strapi marketplace and on npm. Both render the packaged README relative to their own pages, so the relative `pics/...`, `LICENSE` and `CHANGELOG.md` references in 4.13.0 returned 404. Images now load from the project site and links point to GitHub. The README shows eight key screenshots and links the full gallery on the project site. A test fails on any relative image or link URL.
* The README dependency-advisory note now names the current Strapi core advisory (picomatch GHSA-fc5q-39xc-vjpf through `@strapi/utils`) instead of claiming 0 findings.

### Changed

* The npm package no longer ships the `pics/` folder (about 0.5 MB smaller); the README loads its images from the project site.

# [4.13.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.12.0...v4.13.0) (2026-11-12)


### Features

* explain and diagnose untracked Strapi sessions, link sign-ins outside intercepted routes ([#15](https://github.com/Schero94/Magic-Sessionmanager/issues/15)) ([0a8d584](https://github.com/Schero94/Magic-Sessionmanager/commit/0a8d584c1c802c61b412f581c8317a64a77fb336))

## 4.13.0 details (written before the release)

Release type: minor (`feat` and `fix`), no breaking change. No migration needed; existing routes and responses are unchanged, `GET /sessions/stats` gains one field.

### Fixed

* **Strapi sessions created outside Strapi's own REST auth routes are now linked** (`jwtManagement: 'refresh'`). They used to stay without session details and showed up in the "open Strapi sessions" notice:
  * hosts with a custom REST prefix (`api.rest.prefix`, for example `/v1`): no login, refresh, password change or logout was tracked;
  * the GraphQL `login`, `register` and `emailConfirmation` mutations;
  * custom login routes and other plugins that create a session with `strapi.sessionManager('users-permissions')` or the refresh-mode `jwt.issue()` and return the token in the response;
  * intercepted routes whose response carries only an access token (refresh-mode `jwt.issue()`); they no longer fail closed, and an unawaited `jwt.issue()` Promise is resolved so the client gets a real token instead of `{}`.
* A sign-in that the plugin failed closed (503) before its Strapi session was resolved no longer leaves that Strapi session open.
* The untracked-session count no longer includes sessions past their absolute expiry (`absoluteExpiresAt`), which Strapi already rejects.

### Added

* `GET /magic-sessionmanager/sessions/native-only/summary` (admin, `plugin::magic-sessionmanager.access`, read rate limit): count-only diagnostics of untracked Strapi sessions. Created before or after this plugin started tracking, per creation month, by how Strapi created them (sign-in with device details, password change or reset, token only), by device class (from Strapi's device label, first 2,000 rows) and expiring within 7 and 30 days. No session IDs, user data or IP addresses.
* `POST /magic-sessionmanager/sessions/native-only/end` (admin, `plugin::magic-sessionmanager.access`, signed-in administrators only, 5 requests per minute): ends untracked Users & Permissions sessions in batches of 200, at most 5,000 per request, and reports how many remain. Strapi administrator sessions, sessions listed in the plugin and sessions younger than two minutes are never touched. Logged with counts only.
* `GET /sessions/stats` returns `nativeOnlyAfterTracking`: untracked sessions created after the tracking start, or `null` when unknown. The tracking start is stored once at startup in refresh mode (plugin store key `nativeTracking`): the login time of the oldest linked session, or the first start of this version.

### Changed

* **Untracked-session notice on the dashboard.** The blue notice "N open Strapi sessions have no session details" is replaced. It now says these are still-valid Strapi sign-ins (refresh tokens) that are not in the list and are not active or online sessions. It is neutral when every one predates tracking (legacy, expires on its own) and a warning, "possible tracking gap", when any was created afterwards. "Why?" opens the summary; "End these sessions" ends them after a confirmation. "How sessions work" explains untracked sign-ins. All five languages.

### Known limits

* A session whose token never appears in the response that created it (a token sent by email or another channel, stored server-side, created by a background job) cannot be linked. It stays untracked and counts as "created after tracking". Return Strapi's `{ jwt, refreshToken }` from custom login code, or end such sessions from the dashboard.

# [4.12.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.11.0...v4.12.0) (2026-11-10)


### Features

* **sessions:** page, filter and count sessions on the server ([#9](https://github.com/Schero94/Magic-Sessionmanager/issues/9)) ([c389614](https://github.com/Schero94/Magic-Sessionmanager/commit/c38961432d4415ded4b9c37c80414dbe787e518a))

### 4.12.0 details

No breaking change. Callers of `GET /sessions` without paging parameters get the same response as before.

### Changed

* **No 1,000-session limit in the admin.** The dashboard used to load the latest 1,000 sessions and filter, search and page them in the browser, so counts, filters and exports stopped at 1,000 and every load read and enriched all of them. The list is now paged, filtered, searched and sorted on the server with exact totals; only the 25 to 100 rows on the screen are loaded and enriched.
* **The homepage widget loads counts only** (`GET /sessions/stats`) instead of the whole session list every 30 seconds.
* **Analytics covers every session** (`GET /sessions/analytics`): counts, sessions per device and browser, distinct users and the average length are computed in SQL and cached for 30 seconds.
* **Export covers every matching session** up to 50,000 (newest first), read in batches of 1,000 with a cursor. A larger result says so.
* **In `refresh` mode** the list reconciles the rows on the page with one query on Strapi's session table instead of listing the sessions of every user. Open Strapi sessions without session details from this plugin are counted in a notice; they stay listed on each user's sessions panel.

### Added

* `GET /sessions` and `GET /sessions/active` accept `page`, `pageSize` (1-100), `status`, `reason`, `search` (up to 100 characters) and `sort` (whitelisted values). Unknown or out-of-range parameters return 400; pages that start after the first 50,000 matching sessions return 400.
* `GET /sessions/stats`, `GET /sessions/analytics` and `GET /sessions/export`, protected like every admin route (`plugin::magic-sessionmanager.access`).
* Database indexes for the list, counts and export (`login_time`, `last_active`, `is_active` with `last_active`, `login_time` or `termination_reason`, and `native_session_id`), created at startup if missing.

### Security

* The list, statistics, analytics, export and `/users/stats` routes use the read rate limit (120 per minute per admin, raised with `rateLimitReadMax`).
* CSV exports neutralise cells that start with `=`, `+`, `-`, `@`, a tab or a carriage return (spreadsheet formula injection).

### Performance

Measured on PostgreSQL 16 with 50,000 sessions over 10,000 users (Strapi 5.61, synthetic data):

| Request | 4.11.0 | This release |
| --- | --- | --- |
| Dashboard (`legacy-support` mode) | 30 ms, 1,000 rows (730 KB), counts capped at 1,000 | 7 ms for a page of 25 (18 KB); 12 ms page plus exact counts |
| Dashboard (`refresh` mode) | 892 ms, 10,319 queries | 16 ms page plus counts, 13 queries |
| Widget (`refresh` mode) | 814 ms, 10,328 queries | 10 ms, 10 queries, counts only |
| Analytics | latest 1,000 sessions only | every session; 5 ms when cached (30 s) |

Most remaining queries per request are Strapi's admin authentication, permission check and the rate limiter; the plugin's own list work is a COUNT, the page and one user lookup. Admin requests no longer run the end-user "last seen" lookup (three queries each).

### Migration

1. Nothing to do. Rebuild the admin (`npm run build`) after upgrading.
2. Scripts that call `GET /magic-sessionmanager/sessions` without `page` keep working unchanged; add `?page=1&pageSize=100` to page through every session.

# [4.11.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.10.0...v4.11.0) (2026-11-07)


### Features

* remove the license feature and every license server call ([#8](https://github.com/Schero94/Magic-Sessionmanager/issues/8)) ([c5ba2ef](https://github.com/Schero94/Magic-Sessionmanager/commit/c5ba2ef6b3e32f11cfadaed479a6d2e5688b3415))

## 4.11.0 details (written before the release)

Release type: minor. `feat:` removes the license feature; `fix:` corrects the package metadata. No `BREAKING CHANGE` footer, see "Version decision" below.

### Removed

* **The License page and the license feature.** Settings › Session Manager now has two links, **Configuration** and **Analytics**. The License page, its settings link, the pass-through `LicenseGuard` wrapper and the 42 `license.*` messages in each of the five admin languages are gone.
* **All calls to the license server** (`magicapi.fitlex.me`). The plugin makes no install, license or telemetry request of any kind. The only outbound requests are the ones you turn on: ipapi.co lookups, Discord or Slack webhooks, emails through your Email provider and the MaxMind database download.
* **Admin routes** `GET /magic-sessionmanager/license/status` and `POST /magic-sessionmanager/license/auto-create`, `/license/create`, `/license/ping`, `/license/store-key`, with their controller and the `license-guard` service.
* **Environment variables** `MAGIC_LICENSE_SERVER_URL` and `MAGIC_LICENSE_TIMEOUT_MS` (no longer read).

### Changed

* **Stored license data is deleted at startup.** The plugin store keys `licenseKey`, `lastValidated` and `deviceId` (a hash of the server's MAC addresses and host name) are removed with one `deleteMany` statement. It is idempotent and safe when several instances start at once; a failure is logged by error name and retried on the next start. MaxMind GeoIP credentials and all settings are kept.
* **No install warnings from the plugin.** `@strapi/utils` (used by the server code) moved from `peerDependencies` to `dependencies`. `@strapi/design-system`, `@strapi/icons` and `react-intl`, which a Strapi app gets through `@strapi/strapi`, are optional peers (`peerDependenciesMeta`). `@strapi/plugin-users-permissions ^5.0.0` is now a declared peer, because sessions relate to its user type. `react` and `react-dom` peers are `^18.0.0`, as in the Strapi 5 app template.
* **Package metadata:** plain description, `homepage` is the project site (https://schero94.github.io/Magic-Sessionmanager/), `repository.url` uses the `git+https` form that `npm pkg fix` expects, and the keywords describe what the plugin does.
* **README and project site** rewritten: features, a one-minute quick start, examples, performance notes, FAQ and migration notes.

### Fixed

* A unit test for revocation expiry read the clock twice and failed when a second boundary passed in between.
* The first start on a new database no longer logs the warning "Authenticated role not found - skipping permission setup". Users & Permissions can create its roles after the plugin's bootstrap, and the plugin already finished the setup before the first Session Manager API request. The message is now an info line that says so.

### Version decision

Minor, not major. The removed routes were admin routes (admin JWT plus `plugin::magic-sessionmanager.access`) that only the plugin's own License page called, and that page ships in the same package and is removed with them. No feature was ever gated by a key, and the Content API, permissions, settings and session data are unchanged. Anyone who scripted the license routes with an admin token gets 404 or 405 now; see Migration.

### Migration

1. Nothing to do for most apps. Rebuild the admin (`npm run build`) after upgrading, as for every release.
2. Remove scripts that call `/magic-sessionmanager/license/*`, and the variables `MAGIC_LICENSE_SERVER_URL` and `MAGIC_LICENSE_TIMEOUT_MS` if you set them.
3. Bookmarks to `/admin/settings/magic-sessionmanager/license` open an empty settings page, as any unknown settings route does in Strapi 5.61; use Configuration or Analytics.

# [4.10.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.9.1...v4.10.0) (2026-11-07)


### Bug Fixes

* **server:** hold the lockout and rate limits exactly under parallel bursts ([7fd9a1a](https://github.com/Schero94/Magic-Sessionmanager/commit/7fd9a1aed8d3959027a46791ad6603489812f6eb))
* **server:** let a shortened job interval take over an over-long lease ([618f564](https://github.com/Schero94/Magic-Sessionmanager/commit/618f5643ba83ea6a4ee175d65068dad089626d64))


### Features

* **admin:** send the settings revision and explain a concurrent save ([ef4e08a](https://github.com/Schero94/Magic-Sessionmanager/commit/ef4e08a19ac853e37c0affda27c54d1024879ab1))
* **server:** keep lockout, rate limits, jobs and settings consistent across instances ([976fa67](https://github.com/Schero94/Magic-Sessionmanager/commit/976fa67e5299fcb3d02f1852645fecd85bb4419c))

### Release notes: multi-instance deployments (pm2 cluster, Railway replicas)

These notes were written as `[Unreleased]` on the branch and shipped in 4.10.0 (minor: `feat` commits, no breaking change; API clients that send no settings `revision` behave as before).

Every hazard from the multi-instance audit (SM-MI-01 to SM-MI-14) is addressed for several Node processes sharing one database:

* **Failed-login lockout and Content API rate limits are cluster-wide.** Counters live in the new `magic_sm_counters` table (IP and caller keys stored as SHA-256 hashes) and are updated atomically. Before, each process counted on its own, so 8 processes allowed about 8x the configured attempts.
* **Fix: the failed-login lockout never counted wrong passwords** in Strapi 5, because Users & Permissions throws a `ValidationError` and the counting code after `await next()` did not run. Thrown errors are now classified like Strapi's errors middleware does and re-thrown unchanged.
* **Cleanup and retention run on one process per interval** via a job lease (`magic_sm_leases`). Retention now runs about 5 minutes after a start and then daily; before, the first run came 24 hours after a start, so frequent deploys could postpone it indefinitely.
* **Permission setup, session-index creation and all plugin-store writes run in a cluster-wide critical section** (`pg_advisory_xact_lock` on PostgreSQL, lease row elsewhere). Duplicate Core Store rows and duplicate Authenticated-role permissions from parallel first boots are removed automatically.
* **Conditional session updates.** Idle cleanup, the JWT check (idle, expired, legacy reactivation) and `lastActive` updates use compare-and-set `updateMany` calls, so a stale read can no longer revive a terminated session or overwrite a `manual` / `blocked` reason.
* **Settings reach every process within about 2 seconds** through a shared revision. `GET /settings` and `PUT /settings` return `revision`; a `PUT` that sends a stale `revision` gets 409 (the admin shows a new message in five languages). Clients that send no revision behave as before.
* **Shared ipapi.co cache and 429 back-off**, so 8 processes no longer use 8x the quota.
* **Toggle-mode user blocking** is serialised per user; the admin already uses the explicit mode.
* **Encryption key check:** instances with different `SESSION_ENCRYPTION_KEY` values log an error at startup (only an HMAC check value is compared).
* GeoIP status reports `scope: "instance"` and a host fingerprint, because the MMDB file is local to each instance.
* New README section "Running several instances (Railway replicas, pm2 cluster)" with exact configuration, a pm2 ecosystem file, an optional Redis counter store and the Strapi core first-boot caveat.
* New `npm run test:concurrency` (8 processes on SQLite and PostgreSQL) and a CI job with a PostgreSQL 16 service.
* **Fix (found by the 4-process HTTP proof): a parallel burst bypassed the lockout.** The attempt was counted only after the password check, so every request of a burst passed the "is this IP locked?" check first (10 of 48 parallel wrong passwords reached the check with `maxFailedLogins: 5`, limited only by Strapi's own per-process limiter). The attempt is now reserved before the check: at most `maxFailedLogins` failed or still-running attempts per IP reach the password check, cluster-wide. Behaviour change: when more than `maxFailedLogins` login requests from one IP are in flight at the same moment, the extra ones get HTTP 429 with `Retry-After: 1` and the message "Too many login attempts at once. Please try again." They do not lock the IP; only completed failures do. A login that ends with a 5xx gives its reserved attempt back.
* **Fix: shared counters reported a count that included later concurrent hits,** so under a burst the Content API rate limit let fewer requests through than configured (2 of 48 parallel `logout-others` calls with a limit of 10). Counters now return the value written by the request itself (`UPDATE ... RETURNING` on PostgreSQL and SQLite, UPDATE + `SELECT ... FOR UPDATE` in one transaction on MySQL). The same applies to settings revisions.
* **Fix: a shortened cleanup interval could wait for the old job lease.** The idle-cleanup lease lasts one interval; a lease taken under the 30-minute default (for example by the process that ran before a restart) kept blocking the cleanup for up to 30 minutes after the interval was set to 5. A lease that ends more than 60 seconds later than a fresh one would may now be taken over. After a restart without a settings change the job keeps its schedule, so the first run on the new process can come up to one interval after the last run on the old one.
* **Fix: parallel "log out other devices" calls could answer 500.** Two requests (on one or several instances) revoked the same native session; the one that lost the race treated "already revoked" as a failure. A native revoke that is not confirmed now succeeds when the session is no longer active, and still fails when it is.

### Migration to 4.10.0

* On start the plugin creates three tables: `magic_sm_counters`, `magic_sm_leases`, `magic_sm_cache`. The database user needs the `CREATE` privilege once. Strapi's schema sync does not touch these tables.
* New optional config `coordination: { enabled, counterStore }`. `enabled: false` restores per-process state.
* Lockout counters start empty after the upgrade.

## [4.9.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.9.0...v4.9.1) (2026-11-07)


### Bug Fixes

* **admin:** keep the console free of handled request failures ([d5b55ca](https://github.com/Schero94/Magic-Sessionmanager/commit/d5b55ca4efc5d3412c63ee81ad2d9bba21244277))

# [4.9.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.8.0...v4.9.0) (2026-11-07)


### Bug Fixes

* **admin:** analytics and license desktop acceptance ([34a550a](https://github.com/Schero94/Magic-Sessionmanager/commit/34a550a569d287f420630379e0f7b1ded64338cc))
* **admin:** analytics and license mobile acceptance ([ef901b2](https://github.com/Schero94/Magic-Sessionmanager/commit/ef901b2d6a765da50a2f87fbc17e8d46b45dd544))
* **admin:** configuration desktop acceptance ([297a663](https://github.com/Schero94/Magic-Sessionmanager/commit/297a66316ee2dea7d9342010a18061a714ae75ad))
* **admin:** configuration mobile acceptance ([3a67244](https://github.com/Schero94/Magic-Sessionmanager/commit/3a67244b7575bb8c050c71c107f7fdb782c7d6bb))
* **admin:** remove DS-internal style overrides, panel link and page titles ([449564c](https://github.com/Schero94/Magic-Sessionmanager/commit/449564c6a4cdb4281366d9c01c51b4d4973d4b69))
* **admin:** sessions dashboard desktop acceptance ([7dabcf5](https://github.com/Schero94/Magic-Sessionmanager/commit/7dabcf5628bb706fd72e5c68dedde76acc725b17))
* **admin:** sessions dashboard mobile acceptance ([0d06e6d](https://github.com/Schero94/Magic-Sessionmanager/commit/0d06e6d13e0ccf0b9bb1e2ddecc4d61fda594975))
* **admin:** widget and user panel desktop acceptance ([14d942f](https://github.com/Schero94/Magic-Sessionmanager/commit/14d942f9089f33f865baba33e754ec835f4ca0d4))
* **admin:** widget and user panel mobile acceptance ([4b8d7b4](https://github.com/Schero94/Magic-Sessionmanager/commit/4b8d7b48fbfb9887e065bb1e95da36c705ca7718))
* resolve all ESLint findings ([b14636f](https://github.com/Schero94/Magic-Sessionmanager/commit/b14636f13147d30e12a47b84cb15c88f9f3da742))


### Features

* **admin:** apply session information architecture to every screen ([9a4c30d](https://github.com/Schero94/Magic-Sessionmanager/commit/9a4c30dd2af47e4559d5c3521f7ee9d6938e39a9))
* **admin:** rebuild UI on shared Design System blocks and fix review findings ([187dbac](https://github.com/Schero94/Magic-Sessionmanager/commit/187dbacac505abc747e1f761d913f8dc74874bc6))

The following notes for 4.9.0 were moved here on 2026-11-07 from a stale `[Unreleased]` block (branch `claude/sessionmanager-ui-redesign`, released as 4.9.0).

### Known issues in 4.8.0

4.8.0 was released before its acceptance gates closed, although its release-readiness audit said not to publish. It is not accepted. Known defects in 4.8.0, fixed in 4.9.0:

* The Session Details dialog has no accessible name, and focus can land on the page body after Escape.
* Settings field hints, including the GeoIP privacy disclosure, never render.
* Three Settings alerts have close buttons without a name; country chips cannot be removed with the keyboard.
* In `legacy-support` mode, a password reset leaves the user's older sessions usable.
* A failed block followed by a retry of the bodyless toggle unblocks the user.
* The Content API rate limiter is keyed on the raw request path, so varying the path opens a fresh budget.

### Changed

* **Terminology and information architecture** (`docs/plans/2026-11-06-ui-information-architecture.md`). One term per concept on every screen and in all five locales: **End** a session (it stops working, the record stays), **Delete record** (history removed; an open session also ends), **Block user** (no sign-in, all open sessions end). "Terminate", "Terminated", "Clean now", "Remove session details", "Activation" and "Online" for sessions are retired. "Online" now describes users only: a user is online when at least one of their sessions is Active. German uses "Sitzung", "Im Leerlauf", "sperren" for accounts only and formal "Sie" throughout.
* **Session states:** a session is **Active** (open and used within the inactivity timeout), **Idle** (open, unused for longer than the timeout) or **Ended**, and an ended session shows its **end reason**: Logged out, Timed out, Expired, Ended manually, User blocked, or Reason not recorded. Idle covers open sessions only; sessions closed by the idle check show "Ended · Timed out" instead of a red "Terminated" badge. Danger colour is no longer a session state. Rows without a stored reason show "Reason not recorded" instead of being guessed as "Logged out".
* **Settings navigation:** the three links under Settings › Session Manager are **Configuration** (was "General"), **Analytics** and **License** (was "Activation"); routes are unchanged. Configuration has five tabs, deep-linkable with `?tab=`: **Sessions**, **Login protection**, **Location data**, **Alerts**, **Data and retention**. "Reset" is now **Discard changes** (it re-loads the stored values and asks first); "Clean now" is now **Delete ended sessions** and states that idle sessions are not affected. The footer says that other server processes apply saved changes within 30 seconds, instead of "immediately". Login protection copy states that it acts on new sign-ins only and that the IP lockout locks out an IP address for 15 minutes, not the user account. Webhook copy names Discord and Slack only ("or custom endpoints" removed). Country rules read "Allow only listed countries" / "Reject listed countries".
* **Home widget "Online users":** tiles are Online users (of all registered users), Active sessions, Idle sessions and Blocked users. "Online" follows the configured inactivity timeout (`isTrulyActive`) like every other screen, instead of fixed 15 and 30 minute windows; the "Last 15 min", "Last 30 min" and "Offline" tiles are removed, so numbers differ from earlier releases.
* **On-demand location lookup:** the Session details dialog no longer calls `GET /geolocation/:ip` when it opens. Sessions without a stored location offer a **Look up location** button with a note that the IP address can be sent to ipapi.co.
* **Export:** CSV and JSON exports gain an additive **End reason** column. Existing columns are unchanged, but the Status value of rows without a stored reason changes (see Session states).
* **Analytics:** "Online now" is now **Active sessions**; "Logins today / this week" are **Sign-ins in the last 24 hours / last 7 days** (rolling windows). Devices come from the stored device type, with an "Unknown" bucket for sessions without a user agent.
* **Admin UI redesign** to match Strapi's own screens. Shared building blocks (`PageShell`, `SectionCard`, `StatGrid`, `PropertyList`, `StatusBadge`, `ConfirmAction`) are used on every page. Only Design System components, spacing tokens and breakpoints are used: no emoji, colour literals or px font sizes.
* **Dashboard:** export menu (CSV, JSON) in the header; Strapi search, status filter and refresh in one action bar; four equal stat cards (Active, Idle, Ended, All) that set the status filter; status filter (All sessions, Open, Active, Idle, Ended) with an End reason filter for ended sessions; row actions View details, End session (disabled on ended rows) and More actions › Delete record; Design System table without a fixed minimum width, so the Actions column is no longer clipped; row actions reachable by keyboard; page, page size, status and search kept in the URL; native pagination; refreshing keeps the table and the focus in place; an alert when only the latest 1,000 sessions are loaded. Between the medium and large breakpoints the IP address and Signed in columns are hidden; below the medium breakpoint the table becomes a card list.
* **Session details:** named dialog with device icon and status badge; sections for user, session, device, location and security, and technical details; copy button for the session ID; a state sentence that explains why the session is in its state; "Ended at" and "End reason" rows; the security score as "{score}/100" with its threshold note; separate VPN and proxy values; **End session** asks for confirmation, and ended sessions show "This session has already ended." instead.
* **Settings:** split into the five Configuration tabs above with Save and Discard changes in the header, a warning before leaving with unsaved changes, inline validation, and a form that shows what the server actually stored after saving. "Copy for .env" quotes the value so `#` survives. A newly generated key stays hidden until revealed. Countries are chosen with a searchable combobox. The privacy note on IP lookups sits next to the switch that enables them.
* **Analytics, License, home widget, user panel:** equal-height cards and readable bar labels; license details as a property list with a masked key; widget tiles in a 2×2 grid; the user panel shows Online / Not online, "{n} open sessions" and the last activity, with **End all sessions** and **Block user** as equal buttons with confirmation (Unblock user without confirmation) and a "Show all sessions" link to the dashboard filtered by the user's email. After block or unblock the open Content Manager form is updated, so a later Save does not undo it.
* Destructive actions use Strapi's confirmation dialog instead of `window.confirm`.
* All visible text is translated in English, German (formal "Sie"), French, Spanish and Portuguese, and dates use the admin locale.
* CSV and JSON exports use stable English column names, write device type keys (for example `desktop`) and leave missing values empty instead of writing the translated word "Unavailable". Invalid timestamps no longer abort the CSV export.
* Server-side store and provider failures now return 500 (502 for a failed MaxMind download, 503 when the licence server is unreachable) instead of 400. The `{ data: null, error }` envelope is unchanged; clients that check for 400 must be updated.
* Admin session lists no longer include the internal `sessionId` field. Actions use `documentId`; the Content API `/my-sessions` response keeps `sessionId`.
* `POST /magic-sessionmanager/user/:userId/toggle-block` accepts `{ "blocked": true | false }` to set the state, which is safe to retry and is what the admin UI sends. A request without a body still toggles, as before, but is deprecated. A `blocked` value that is not a boolean returns 400. The response adds `mode` (`explicit` or `toggle`).
* Session objects in admin and Content API responses no longer include `nativeSessionId` (token and token-hash fields were already removed).
* Admin `POST /magic-sessionmanager/sessions/:sessionId/terminate` returns 404 for an unknown session, and `POST /magic-sessionmanager/user/:userId/terminate-all` returns 404 for an unknown user. Both answered 200 before.
* Admin `POST /magic-sessionmanager/sessions/clean-inactive` returns 500 with `deletedCount` and `failedCount` when some records cannot be removed, instead of stopping and reporting success.
* Settings `PUT`: a webhook URL on a host other than Discord or Slack is rejected with a field error instead of being saved as empty, and an email template longer than its limit (subject 200, HTML 10,000, text 5,000 characters) is rejected instead of being cut off.
* The opt-in `plugin::magic-sessionmanager.session-required` policy follows the global token check more closely. With Strict token check it now also returns 401 when the user cannot be resolved, when settings or the session lookup fail, and, with `jwtManagement: 'refresh'`, when Strapi verified no native session or the session row does not match it. Relaxed behaviour is unchanged. No plugin route attaches the policy.
* If the plugin settings cannot be read from the store, IP location lookup is turned off as well (Strict token check was already enforced in that case) until the store recovers, so the static defaults cannot override a saved opt-out.
* Every admin page sets the browser tab title, for example "Sessions | Strapi".

### Fixed

* A successful password reset ends every older session of the user in both JWT modes; if that fails, the reset fails closed.
* The Content API rate limiter keys buckets on the matched route instead of the raw path, and admin settings can only make the write limit stricter.
* A partial settings update keeps omitted fields; invalid values are rejected with field errors instead of being clamped silently.
* `store-key` rejects non-string keys and invalid emails before calling the licence server.
* Deleting another user's session answers exactly like a missing session, so session IDs cannot be probed.
* Blocking a user from the admin revokes the user's sessions once instead of twice.
* `tests/isolated-fallback-logout-http.test.js` skips with a clear message instead of failing when no Strapi host dependencies are available.
* iPad user agents are recorded as tablets, and iPhone and iPad sessions report iOS instead of macOS.
* IPv4-mapped IPv6 addresses in expanded or hexadecimal form are recognised as private or loopback addresses, so they are no longer sent to a location provider.

### Documentation and maintenance

* README and the project site (`docs/site`) are rewritten for the new screens and terminology. They include a configuration, Content API and Admin API reference checked against the code, a section on the opt-in `session-required` policy and a maintenance status. The screenshots in `pics/` and `docs/site/img/` are new and show synthetic data only.
* Dependabot proposes weekly patch and minor updates. A workflow merges a Dependabot pull request that is not a major update once tests, type checks, build, verify and a critical-level production audit pass. The lint step runs only if a `lint` script exists, and there is none yet. Merges use `GITHUB_TOKEN`, so they do not trigger the release workflow.

# [4.8.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.7.2...v4.8.0) (2026-11-06)


### Bug Fixes

* align CI installs with lockfile settings ([ad9e7ed](https://github.com/Schero94/Magic-Sessionmanager/commit/ad9e7eda60e4a5e5f7479532085946869e3d7f96))
* pass npm credentials to release workflow ([6a6d17d](https://github.com/Schero94/Magic-Sessionmanager/commit/6a6d17d740c8b6a80d72b057a548a8c649ba3651))


### Features

* add Strapi-native end-user session management ([2f00880](https://github.com/Schero94/Magic-Sessionmanager/commit/2f00880337bf590e4e5cbc8059c31fd0d18aee05))
* improve session settings and admin access ([36ccd50](https://github.com/Schero94/Magic-Sessionmanager/commit/36ccd503433a7b8d6ade9e7d0ec971ba124518aa))

The native Strapi Users & Permissions end-user session support from 2f00880 covers sessions with `jwtManagement: 'refresh'` and keeps `legacy-support`, Magic session metadata and history, and the existing endpoint contracts. The plugin does not change host authentication configuration. Strapi administrator-account sessions remain out of scope. (Moved here from a stale `[Unreleased]` block on 2026-11-06.)

## [4.7.2](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.7.1...v4.7.2) (2026-07-11)


### Bug Fixes

* **auth:** restore reliable session logout ([dcade5f](https://github.com/Schero94/Magic-Sessionmanager/commit/dcade5fd98d4a10e969ce26625c86c2711fc8cb1))

## [4.7.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.7.0...v4.7.1) (2026-07-10)


### Bug Fixes

* harden session lifecycle and admin analytics ([8f32862](https://github.com/Schero94/Magic-Sessionmanager/commit/8f328626460988b1c75a10e580ad300bc81ccb0b))

# [4.7.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.6.4...v4.7.0) (2026-07-09)


### Bug Fixes

* define analytics float animation ([e248680](https://github.com/Schero94/Magic-Sessionmanager/commit/e248680989e68b4cf082d50b565e978ce50d316d))


### Features

* support local GeoLite2 City database ([298d2a0](https://github.com/Schero94/Magic-Sessionmanager/commit/298d2a0948dd1a08f06ee70ada3953ed7d4dd2e6))

## [4.6.4](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.6.3...v4.6.4) (2026-07-09)


### Bug Fixes

* harden geoip and session handling ([22729d4](https://github.com/Schero94/Magic-Sessionmanager/commit/22729d4fde406d62fe6f61e0a048903c7071b062))

## [4.6.3](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.6.2...v4.6.3) (2026-06-23)


### Bug Fixes

* **session:** avoid touching sessions after logout ([a1791e5](https://github.com/Schero94/Magic-Sessionmanager/commit/a1791e5e953dc6075cd2d5a76ca1266f15f1dad2))

## [4.6.2](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.6.1...v4.6.2) (2026-06-23)


### Bug Fixes

* **security:** avoid logging license keys ([448717c](https://github.com/Schero94/Magic-Sessionmanager/commit/448717cdc1a549238b3696a765f3051112ef1049))

## [4.6.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.6.0...v4.6.1) (2026-06-21)


### Bug Fixes

* **docs:** document MaxMind credentials required by geoip updater CLI ([863629b](https://github.com/Schero94/Magic-Sessionmanager/commit/863629b621c0a4047eb18dcac5755e4dd3560eaf))

# [4.6.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.5.13...v4.6.0) (2026-06-21)


### Features

* add local GeoIP firewall and free session manager ([f99e4db](https://github.com/Schero94/Magic-Sessionmanager/commit/f99e4db4256c5ca2dbfac4709875e6992d640c0e))

## [4.5.13](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.5.12...v4.5.13) (2026-04-21)


### Bug Fixes

* **build:** use non-destructured require for @strapi/utils ([1402eef](https://github.com/Schero94/Magic-Sessionmanager/commit/1402eeff18cd6469cc4f9b177637896115652993))

## [4.5.12](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.5.11...v4.5.12) (2026-04-21)


### Bug Fixes

* **build:** declare @strapi/utils as peerDependency — preventive zod/v4 fix ([729e794](https://github.com/Schero94/Magic-Sessionmanager/commit/729e79461b92c5b95c37685d1e0bdba45bbc8422))

## [4.5.11](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.5.10...v4.5.11) (2026-04-21)


### Bug Fixes

* **rbac:** make plugin::magic-sessionmanager.access visible in role editor ([21779d8](https://github.com/Schero94/Magic-Sessionmanager/commit/21779d824294c962db9b3dc73e8f0ee2036e361c))

## [4.5.10](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.5.9...v4.5.10) (2026-04-21)


### Bug Fixes

* **build:** pin @strapi/sdk-plugin to ^5.4.0 — v6 produces broken 23-line stub bundles ([7e8784b](https://github.com/Schero94/Magic-Sessionmanager/commit/7e8784b3115604763007b1b34bb369a216e4001a))

## [4.5.9](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.5.8...v4.5.9) (2026-04-21)


### Bug Fixes

* **deps:** pin styled-components to ^6.3.9 to avoid npm ci ERESOLVE ([81aaacd](https://github.com/Schero94/Magic-Sessionmanager/commit/81aaacdb6f6ecb9cef01500c96793349393509bd))

## [4.5.8](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.5.7...v4.5.8) (2026-04-20)


### Bug Fixes

* **license:** raise fetch timeout to 12s + add 1 retry, downgrade grace-period log to info ([6f02c20](https://github.com/Schero94/Magic-Sessionmanager/commit/6f02c20c21190826619d5ee7fce8a6079debc767))

## [4.5.7](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.5.6...v4.5.7) (2026-04-20)


### Bug Fixes

* **deps:** bump devDependencies (sdk-plugin v6, design-system 2.2, styled-components 6.4) ([bf9a743](https://github.com/Schero94/Magic-Sessionmanager/commit/bf9a7433995dc96c23f8f4a149081fe858b7332f))

## [4.5.6](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.5.5...v4.5.6) (2026-04-20)


### Bug Fixes

* **enduser:** honest logout message + consistent 5xx envelope across session controller ([7e5f6b8](https://github.com/Schero94/Magic-Sessionmanager/commit/7e5f6b81781d494981a2eae835e2ec11d7eda3d2))

## [4.5.5](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.5.4...v4.5.5) (2026-04-20)


### Bug Fixes

* **security:** enforce plugin-access permission on every admin route ([7935a63](https://github.com/Schero94/Magic-Sessionmanager/commit/7935a6304bfebeb17d17fdc1146917bf3185eef0))

## [4.5.4](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.5.3...v4.5.4) (2026-04-20)


### Bug Fixes

* **login,logout:** no-login-drop-off for OAuth/TOTP, add /logout-others ([afeebb2](https://github.com/Schero94/Magic-Sessionmanager/commit/afeebb2e7ab4b74d8f261975a5720d4c9d7ac9e6))

## [4.5.3](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.5.2...v4.5.3) (2026-04-20)


### Bug Fixes

* **ux,dx:** communicate termination reason, consistent 401s, grace-aware endpoints ([3eb5bc2](https://github.com/Schero94/Magic-Sessionmanager/commit/3eb5bc25bf55d78d7f7f84f286d45e1fa4c2ceeb))

## [4.5.2](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.5.1...v4.5.2) (2026-04-20)


### Bug Fixes

* **settings:** implement geofencing UI, dynamic cleanupInterval, retention cleanup ([50d7ee0](https://github.com/Schero94/Magic-Sessionmanager/commit/50d7ee0ca2a5b7bf3016aae72f1ab5a3b0d34d63))

## [4.5.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.5.0...v4.5.1) (2026-04-20)


### Bug Fixes

* **settings:** wire sessionCreationGraceMs and cleanupUseDbDirect end-to-end ([782278c](https://github.com/Schero94/Magic-Sessionmanager/commit/782278ce21be7ef431fdbafb99185df68fd618c2))

# [4.5.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.4.7...v4.5.0) (2026-04-20)


### Bug Fixes

* **rbac:** keep routes functional, only hide UI for unpermitted roles ([97744f7](https://github.com/Schero94/Magic-Sessionmanager/commit/97744f75a56305176c8136a6cbeaf778d30bfce8))
* **session,security:** close 11 correctness and hardening gaps ([7742c9c](https://github.com/Schero94/Magic-Sessionmanager/commit/7742c9c7c56022c40c7a753a5848d19dc6f90aac))


### Features

* **notifications,security:** slack webhook, new-location alerts, lockout ([ccfe87a](https://github.com/Schero94/Magic-Sessionmanager/commit/ccfe87a33da3cea5b15ea8071e49b3ec1609c6b2))
* **rbac:** add access permission for role-based visibility ([6310696](https://github.com/Schero94/Magic-Sessionmanager/commit/6310696d21c7090f45805b2625d3a6035fabad90))

# [4.5.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.4.7...v4.5.0) (2026-04-20)


### Bug Fixes

* **rbac:** keep routes functional, only hide UI for unpermitted roles ([97744f7](https://github.com/Schero94/Magic-Sessionmanager/commit/97744f75a56305176c8136a6cbeaf778d30bfce8))


### Features

* **notifications,security:** slack webhook, new-location alerts, lockout ([ccfe87a](https://github.com/Schero94/Magic-Sessionmanager/commit/ccfe87a33da3cea5b15ea8071e49b3ec1609c6b2))
* **rbac:** add access permission for role-based visibility ([6310696](https://github.com/Schero94/Magic-Sessionmanager/commit/6310696d21c7090f45805b2625d3a6035fabad90))

# [4.5.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.4.7...v4.5.0) (2026-04-15)


### Bug Fixes

* **rbac:** keep routes functional, only hide UI for unpermitted roles ([97744f7](https://github.com/Schero94/Magic-Sessionmanager/commit/97744f75a56305176c8136a6cbeaf778d30bfce8))


### Features

* **rbac:** add access permission for role-based visibility ([6310696](https://github.com/Schero94/Magic-Sessionmanager/commit/6310696d21c7090f45805b2625d3a6035fabad90))

## [4.4.7](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.4.6...v4.4.7) (2026-02-27)


### Bug Fixes

* prevent old terminated sessions from blocking new magic-link logins ([5c6c4ae](https://github.com/Schero94/Magic-Sessionmanager/commit/5c6c4aecd58d6a19d5794b1de4d05ad1c0691031))

## [4.4.6](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.4.5...v4.4.6) (2026-02-16)


### Bug Fixes

* comprehensive security audit - 30 fixes across 14 files ([9372c9f](https://github.com/Schero94/Magic-Sessionmanager/commit/9372c9ff1aadcb4a118f5c16eaea848ccdd44144))

## [4.4.5](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.4.4...v4.4.5) (2026-02-16)


### Bug Fixes

* critical security hardening for license routes, SSRF, and encryption ([beb35b7](https://github.com/Schero94/Magic-Sessionmanager/commit/beb35b7461338c08a085bfce14020d3120fb90fd))

## [4.4.4](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.4.3...v4.4.4) (2026-02-08)


### Bug Fixes

* use props.theme.colors.neutral0 for dark mode card backgrounds ([1a33e81](https://github.com/Schero94/Magic-Sessionmanager/commit/1a33e81a4ebed1504eb0b8936d035f398570c94b))

## [4.4.3](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.4.2...v4.4.3) (2026-02-07)


### Bug Fixes

* dark/light mode compatibility for entire admin UI ([f6b1e9e](https://github.com/Schero94/Magic-Sessionmanager/commit/f6b1e9ed48915b68feffe615b52f063c07c0a10e))

## [4.4.2](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.4.1...v4.4.2) (2026-01-29)


### Bug Fixes

* add terminatedManually session reactivation feature documentation ([fdde3a2](https://github.com/Schero94/Magic-Sessionmanager/commit/fdde3a23582acca94ee99f8692395db0a131bc1d))

## [4.4.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.4.0...v4.4.1) (2026-01-29)


### Bug Fixes

* check specific session by token hash instead of any user session ([c8950d8](https://github.com/Schero94/Magic-Sessionmanager/commit/c8950d8131472f6c29dc8667d35603651900133b))

# [4.4.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.3.4...v4.4.0) (2026-01-29)


### Features

* add terminatedManually field for session reactivation ([8887500](https://github.com/Schero94/Magic-Sessionmanager/commit/88875009ff00477253acb7f6cefba25d2c2f4a4f))

## [4.3.4](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.3.3...v4.3.4) (2026-01-28)


### Bug Fixes

* always block explicitly logged out users ([3397e10](https://github.com/Schero94/Magic-Sessionmanager/commit/3397e10a03ecfbe80193c2bddaf5e1db8c008472))

## [4.3.3](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.3.2...v4.3.3) (2026-01-28)


### Bug Fixes

* make session blocking opt-in with strictSessionEnforcement ([b089c2b](https://github.com/Schero94/Magic-Sessionmanager/commit/b089c2b0e43f5e80a3fe3784b67b8dcccc138343))

## [4.3.2](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.3.1...v4.3.2) (2026-01-28)


### Bug Fixes

* prevent numeric ID fallback in session creation ([370fb57](https://github.com/Schero94/Magic-Sessionmanager/commit/370fb578a5da2748b8a46c5dbdbdf789031434d9))

## [4.3.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.3.0...v4.3.1) (2026-01-26)


### Bug Fixes

* Session tracking and UI improvements ([d7ec24c](https://github.com/Schero94/Magic-Sessionmanager/commit/d7ec24cd2063a7e3f4b5065094feb5848d10aaea))

# [4.3.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.2.16...v4.3.0) (2026-01-26)


### Features

* **admin:** add styled buttons and session heartbeat ([789a967](https://github.com/Schero94/Magic-Sessionmanager/commit/789a9671ce26bd8827b961df891fbc23cdac3ff2))

## [4.2.16](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.2.15...v4.2.16) (2026-01-09)


### Bug Fixes

* **middleware:** exclude auth endpoints from session validation ([830bec4](https://github.com/Schero94/Magic-Sessionmanager/commit/830bec4a9c52958883452b22d6aab6b294d50b5d))

## [4.2.15](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.2.14...v4.2.15) (2026-01-04)


### Bug Fixes

* use relative paths for menu and settings links ([667020c](https://github.com/Schero94/Magic-Sessionmanager/commit/667020c045e7ad5afe0f7156a9f8d88570507a2f))

## [4.2.14](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.2.13...v4.2.14) (2026-01-04)


### Bug Fixes

* exclude admin panel routes from session validation ([82e37b2](https://github.com/Schero94/Magic-Sessionmanager/commit/82e37b2508ff3d8aebc2230902ce4f739d8a4b6b))

## [4.2.13](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.2.12...v4.2.13) (2026-01-03)


### Bug Fixes

* optimize session lookups and add geolocation on-demand ([bfaa693](https://github.com/Schero94/Magic-Sessionmanager/commit/bfaa6930678e4047df0a6b3ff6f822ac1aa212dd))

## [4.2.12](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.2.11...v4.2.12) (2026-01-02)


### Bug Fixes

* store geoLocation and device info on session creation ([64ca261](https://github.com/Schero94/Magic-Sessionmanager/commit/64ca26112fa459e11d833770d01cbceee868151f))

## [4.2.11](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.2.10...v4.2.11) (2026-01-02)


### Bug Fixes

* use tokenHash for O(1) session lookup, add UA parser for device info ([34787ae](https://github.com/Schero94/Magic-Sessionmanager/commit/34787aeb228ea3091bd1f7ecb4ab8a6ab3cdcecf))

## [4.2.10](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.2.9...v4.2.10) (2026-01-01)


### Performance Improvements

* add database index on tokenHash for true O(1) lookup ([f923b06](https://github.com/Schero94/Magic-Sessionmanager/commit/f923b0632823903d1a45b5b306403b44de3b4627))

## [4.2.9](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.2.8...v4.2.9) (2026-01-01)


### Performance Improvements

* O(1) session lookup via tokenHash instead of O(n) decrypt loop ([1d68fa0](https://github.com/Schero94/Magic-Sessionmanager/commit/1d68fa0b29e89945eeabf57e54b2c438cb6bda76))

## [4.2.8](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.2.7...v4.2.8) (2026-01-01)


### Bug Fixes

* update session activity on ALL requests with valid JWT ([702d3ad](https://github.com/Schero94/Magic-Sessionmanager/commit/702d3ad3442520cf9a1865d8b6164ef87d1c73b6))

## [4.2.7](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.2.6...v4.2.7) (2025-12-28)


### Bug Fixes

* bump version to 4.2.7 ([c6c86a6](https://github.com/Schero94/Magic-Sessionmanager/commit/c6c86a620c1e99b895de6de8ffe221751ad489a6))
* validate specific JWT session on each request, add enduser session management endpoints ([c07a5a1](https://github.com/Schero94/Magic-Sessionmanager/commit/c07a5a149f91140c189eb16498395fd5d8905105))

## [4.2.6](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.2.5...v4.2.6) (2025-12-14)


### Bug Fixes

* clean up README formatting ([d2082bd](https://github.com/Schero94/Magic-Sessionmanager/commit/d2082bd5387f644970eae83b8cb2b8aa938df2dd))

## [4.2.5](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.2.4...v4.2.5) (2025-12-14)


### Bug Fixes

* remove source folders from npm package ([d64f279](https://github.com/Schero94/Magic-Sessionmanager/commit/d64f279015fe1ada50e580e6a02eca2ed1b3b227))

## [4.2.4](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.2.3...v4.2.4) (2025-12-14)


### Bug Fixes

* enable npm provenance with OIDC trusted publishing ([f66106c](https://github.com/Schero94/Magic-Sessionmanager/commit/f66106ccdb716fd8be25d462c1b25bc51d4ba3a8))

## [4.2.3](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.2.2...v4.2.3) (2025-12-14)


### Bug Fixes

* update release workflow for new npm token requirements ([88b70ff](https://github.com/Schero94/Magic-Sessionmanager/commit/88b70ffd9e697085ce99f6e89ea971b78caa1c92))

## [4.2.2](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.2.1...v4.2.2) (2025-12-14)


### Bug Fixes

* add debug mode documentation to README ([f675180](https://github.com/Schero94/Magic-Sessionmanager/commit/f675180890dffb40c933e80917d9806da07b6d8d))

## [4.2.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.2.0...v4.2.1) (2025-12-14)


### Bug Fixes

* add debug mode for plugin logging ([1eff03a](https://github.com/Schero94/Magic-Sessionmanager/commit/1eff03af93a1905d52044467d697d965d564860e))

# [4.2.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.1.0...v4.2.0) (2025-12-08)


### Features

* enhance pull request template with session management specific sections and security checklist ([bcf9782](https://github.com/Schero94/Magic-Sessionmanager/commit/bcf9782068808d955dbcced2801d3e6eecbe9f31))

# [4.1.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.0.3...v4.1.0) (2025-12-08)


### Features

* enhance GitHub issue templates with session management specific fields and feature request template ([78188de](https://github.com/Schero94/Magic-Sessionmanager/commit/78188dee1711ecd82ce548faceb34917bd907246))

## [4.0.3](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.0.2...v4.0.3) (2025-12-08)


### Bug Fixes

* update CI workflow to use Node.js 22 for compatibility with dependencies ([113e02e](https://github.com/Schero94/Magic-Sessionmanager/commit/113e02e1991bbd296eed2a30dfb4ee42e6dc4718))

## [4.0.2](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.0.1...v4.0.2) (2025-12-08)


### Bug Fixes

* add GitHub templates for better open-source collaboration ([4322fd4](https://github.com/Schero94/Magic-Sessionmanager/commit/4322fd4f69210320921a1a1aee1459da4fe29a0c))

## [4.0.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v4.0.0...v4.0.1) (2025-12-05)


### Bug Fixes

* replace emojis with text prefixes for better compatibility ([a8b319e](https://github.com/Schero94/Magic-Sessionmanager/commit/a8b319e0b0cf8b71a4da4aafa454adaf9e60203d))

# [4.0.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v3.7.0...v4.0.0) (2025-12-04)


### Bug Fixes

* migrate to Strapi v5 Document Service API ([6ab18d0](https://github.com/Schero94/Magic-Sessionmanager/commit/6ab18d0577ed5733d6737b79b28b53ef00ba81a5))
* Strapi v5 compliance - use documentId instead of id ([08a061e](https://github.com/Schero94/Magic-Sessionmanager/commit/08a061ec5348c423e2999c1c15d0b2f5ec7e1682))


### BREAKING CHANGES

* Complete migration from Entity Service to Document Service API

- Migrate all strapi.entityService calls to strapi.documents()
- Fix Deep Filtering: Use { user: { documentId: userId } } syntax
- Remove all emojis from logs (54 instances)
- Replace with text prefixes: [SUCCESS], [ERROR], [WARNING]
- Remove unused Textarea imports (8 files)
- Add UID constants for better maintainability

This is a critical Strapi v5 compatibility update.
All session management now uses the modern Document Service API.

# [3.7.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v3.6.0...v3.7.0) (2025-11-10)


### Features

* Add Spanish, French, and Portuguese translations (5 languages total) ([d8bd41d](https://github.com/Schero94/Magic-Sessionmanager/commit/d8bd41d24101f932877cc8edcf1d00c2379ec68a))

# [3.6.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v3.5.0...v3.6.0) (2025-11-09)


### Features

* Add license protection clause matching MagicMark ([0bc7508](https://github.com/Schero94/Magic-Sessionmanager/commit/0bc7508e5cd0c41286faa681dbe6987b68292539))

# [3.5.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v3.4.0...v3.5.0) (2025-11-09)


### Features

* Add homepage widget screenshot to README ([ee6b7f6](https://github.com/Schero94/Magic-Sessionmanager/commit/ee6b7f631b2ea9b5aa2aabea8be9914ca020ec26))

# [3.4.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v3.3.2...v3.4.0) (2025-11-09)


### Features

* Add screenshots for README documentation ([3c59705](https://github.com/Schero94/Magic-Sessionmanager/commit/3c597051914f1992d6bc1d0c3294ee010ff53bf6))

## [3.3.2](https://github.com/Schero94/Magic-Sessionmanager/compare/v3.3.1...v3.3.2) (2025-11-09)


### Bug Fixes

* Increase test delays to 8+ seconds before refresh token test ([fbe5dad](https://github.com/Schero94/Magic-Sessionmanager/commit/fbe5dadfc8ec418672c483031199a4e51c895157))

## [3.3.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v3.3.0...v3.3.1) (2025-11-09)


### Bug Fixes

* Correct Strapi v5 refresh endpoint to /api/auth/refresh ([a4cccbf](https://github.com/Schero94/Magic-Sessionmanager/commit/a4cccbfe5014e05b49080b46d9732bc430bfb031))

# [3.3.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v3.2.1...v3.3.0) (2025-11-09)


### Features

* Complete Refresh Token tracking and blocking system ([0451590](https://github.com/Schero94/Magic-Sessionmanager/commit/0451590177e610be26f1120d1327f6a5aac2c8a4))

## [3.2.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v3.2.0...v3.2.1) (2025-11-09)


### Bug Fixes

* Allow admin users to view any user's sessions (fixes 403 error) ([87994de](https://github.com/Schero94/Magic-Sessionmanager/commit/87994deac122030dffa306d895081a970d49de3b))

# [3.2.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v3.1.0...v3.2.0) (2025-11-09)


### Features

* Add encryption key generator in Admin Panel with comprehensive docs ([fc24163](https://github.com/Schero94/Magic-Sessionmanager/commit/fc241633aa5c553fcbbf2c1710f85eb21207a60e))

# [3.1.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v3.0.2...v3.1.0) (2025-11-09)


### Features

* Add JWT encryption and unique session IDs for enhanced security ([9c6e265](https://github.com/Schero94/Magic-Sessionmanager/commit/9c6e265c4f3e0342d9d0929bac320cb812a8aff6))

## [3.0.2](https://github.com/Schero94/Magic-Sessionmanager/compare/v3.0.1...v3.0.2) (2025-11-09)


### Bug Fixes

* Correct admin API route paths (remove /admin/ prefix) ([b238e85](https://github.com/Schero94/Magic-Sessionmanager/commit/b238e857c0cc5ba54f273eb2abe707af00bccfd1))

## [3.0.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v3.0.0...v3.0.1) (2025-11-09)


### Bug Fixes

* Use admin API routes in admin components (fixes 401 error) ([98e2c88](https://github.com/Schero94/Magic-Sessionmanager/commit/98e2c88f97aaf821ebaf51a5da225ed9df5cf15b))

# [3.0.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v2.1.0...v3.0.0) (2025-11-09)


### Bug Fixes

* Change collectionName to magic_sessions to avoid conflicts ([9fd69e6](https://github.com/Schero94/Magic-Sessionmanager/commit/9fd69e6291e705376bdfbb18fc41d6ca236e7893))


### BREAKING CHANGES

* Database table name changed from 'sessions' to 'magic_sessions'

The generic name 'sessions' can conflict with other plugins or Strapi internals.
Using 'magic_sessions' ensures no naming conflicts.

- Changed: collectionName from 'sessions' to 'magic_sessions'
- Prevents: 'DB table sessions already exists' error
- Better namespacing for plugin data

Existing users (if any) will need to migrate data or clear the database.

# [2.1.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v2.0.5...v2.1.0) (2025-11-09)


### Features

* Hide session collection from Content Manager ([6a566a9](https://github.com/Schero94/Magic-Sessionmanager/commit/6a566a94b3d7fc6e99d4ea7bd3d85bb75bdbde39))

## [2.0.5](https://github.com/Schero94/Magic-Sessionmanager/compare/v2.0.4...v2.0.5) (2025-11-09)


### Bug Fixes

* Remove inversedBy from user relation (one-way relation) ([ed1f4f7](https://github.com/Schero94/Magic-Sessionmanager/commit/ed1f4f78d05e750e631a5e9b17442f8bb50060be))

## [2.0.4](https://github.com/Schero94/Magic-Sessionmanager/compare/v2.0.3...v2.0.4) (2025-11-09)


### Bug Fixes

* Use short key 'session' in content-types export (Strapi v5 requirement) ([0b5343c](https://github.com/Schero94/Magic-Sessionmanager/commit/0b5343c60b611fd9b94d13402eb19d90cbc3d718))

## [2.0.3](https://github.com/Schero94/Magic-Sessionmanager/compare/v2.0.2...v2.0.3) (2025-11-09)


### Bug Fixes

* Export contentTypes in server index to register session schema ([f87fdf4](https://github.com/Schero94/Magic-Sessionmanager/commit/f87fdf465c5f548a6a1b144dc13e596a47e44b0d))

## [2.0.2](https://github.com/Schero94/Magic-Sessionmanager/compare/v2.0.1...v2.0.2) (2025-11-09)


### Bug Fixes

* Include server and admin source files in NPM package ([8cbe0fd](https://github.com/Schero94/Magic-Sessionmanager/commit/8cbe0fd3e13e126a24d6b6c39e4a2150a136d881))

## [2.0.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v2.0.0...v2.0.1) (2025-11-09)


### Bug Fixes

* Add missing session content-type schema ([4f8aa30](https://github.com/Schero94/Magic-Sessionmanager/commit/4f8aa309351f7e440e6eb77eab46ea79796025ac))

# [2.0.0](https://github.com/Schero94/Magic-Sessionmanager/compare/v1.0.1...v2.0.0) (2025-11-09)


### Bug Fixes

* Correct content-type UID from api:: to plugin:: namespace ([7451136](https://github.com/Schero94/Magic-Sessionmanager/commit/7451136fbaeaf742873dd80a6780ac6dfe27ffb9))


### BREAKING CHANGES

* Changed all references from 'api::session.session' to 'plugin::magic-sessionmanager.session'

- Fixed: Cannot destructure property 'kind' runtime error
- Updated: session.js service with correct UID
- Updated: session.js controller with correct UID
- Updated: bootstrap.js middleware with correct UID
- Updated: last-seen.js middleware with correct UID
- Updated: README.md documentation with correct UID

This fixes the error when using plugin via NPM:
'Cannot destructure property kind of strapi.getModel(...) as it is undefined'

## [1.0.1](https://github.com/Schero94/Magic-Sessionmanager/compare/v1.0.0...v1.0.1) (2025-11-09)


### Bug Fixes

* Fix styled-components v6 keyframes compatibility ([d3cfafc](https://github.com/Schero94/Magic-Sessionmanager/commit/d3cfafc582bee805a0af55ce83f5c37b578d6655))

# 1.0.0 (2025-11-09)


### Bug Fixes

* Add missing plugin entry files and LICENSE for NPM publishing ([ffc226c](https://github.com/Schero94/Magic-Sessionmanager/commit/ffc226cfac337e54bfa1b0ce4dd6656c275a23fd))
* Correct workflow step order - build before verify ([fe86334](https://github.com/Schero94/Magic-Sessionmanager/commit/fe86334a109aecba0e3a423738592d8144f5e601))


### Features

* Add NPM semantic-release and GitHub Actions workflows ([6ab4eab](https://github.com/Schero94/Magic-Sessionmanager/commit/6ab4eabb78aa05a2bbbec89aa0c47b2f8cd8d546))
