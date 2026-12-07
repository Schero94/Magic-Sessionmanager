/**
 * Rehearses the compatibility canary's version-guard bump for the next Strapi minor.
 *
 * The canary (`.github/scripts/compat-canary.mjs`) raises the guards of
 * `.github/compat-canary.json` when a newer Strapi minor passes, shifts the version numbers in the
 * listed files and runs the tests. If a test spells a version in a form the shift misses (for
 * example a regular expression such as `/5\.65\.0/`), the shifted tests fail, the canary cannot
 * propose the bump, and "Sign in as another admin" stays disabled on the new Strapi release.
 *
 * This script applies the same bump to the next minor, runs the test files named in the guards'
 * `shift` lists, and always restores the original files. Exit code 0 when they pass.
 *
 * Usage: `npm run test:guard-rehearsal`
 */
import console from 'node:console';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';

import { applyGuards } from '../.github/scripts/compat-canary.mjs';

const STRAPI_MAJOR = 5;
const config = JSON.parse(readFileSync('.github/compat-canary.json', 'utf8'));
const guards = config.guards || [];
if (guards.length === 0) {
  console.log('No version guards configured; nothing to rehearse.');
  process.exit(0);
}

/**
 * Highest tested minor of a guard, read with the guard's own pattern.
 * @param {{name: string, file: string, pattern: string}} guard Guard from compat-canary.json.
 * @returns {number} The minor the guard currently allows.
 * @throws {Error} When the pattern does not match the guard file.
 */
function currentMinor(guard) {
  const match = new RegExp(guard.pattern).exec(readFileSync(guard.file, 'utf8'));
  if (!match) throw new Error(`guard "${guard.name}": pattern not found in ${guard.file}`);
  return Number(match[1]);
}

const nextMinor = Math.min(...guards.map(currentMinor)) + 1;
const nextVersion = `${guards[0].major ?? STRAPI_MAJOR}.${nextMinor}.0`;

/** Original content of every file the bump changes, restored in `finally`. */
const originals = new Map();
const io = {
  read: (file) => readFileSync(file, 'utf8'),
  write: (file, text) => {
    if (!originals.has(file)) originals.set(file, readFileSync(file, 'utf8'));
    writeFileSync(file, text);
  },
};

const shifted = guards.flatMap((guard) => guard.shift || []);
const serverTests = shifted.filter((file) => /^tests\/[^/]+\.test\.(c|m)?js$/.test(file));
const adminTests = shifted.filter((file) => /^tests\/admin\/[^/]+\.test\.jsx$/.test(file));

/**
 * Runs Node with the given arguments and inherits its output.
 * @param {string[]} args Arguments after the Node executable.
 * @returns {number} The exit status (1 when the process could not start).
 */
function node(args) {
  return spawnSync(process.execPath, args, { stdio: 'inherit' }).status ?? 1;
}

// An exception from applyGuards (a guard pattern that no longer matches) exits non-zero by itself.
let status;
try {
  const { raised, files } = applyGuards(config, nextVersion, io);
  for (const { name, from, to } of raised) console.log(`Rehearsal: "${name}" ${from} -> ${to}`);
  console.log(
    `Changed ${files.length} files; running ${serverTests.length + adminTests.length} test files.`
  );
  status = serverTests.length ? node(['--test', ...serverTests]) : 0;
  if (status === 0 && adminTests.length) {
    status = node(['--import', './tests/admin/harness/setup.mjs', '--test', ...adminTests]);
  }
} finally {
  for (const [file, text] of originals) writeFileSync(file, text);
}

if (status !== 0) {
  console.error(
    `Guard rehearsal failed: after the canary's bump to Strapi ${nextVersion} the tests above fail. ` +
      'Write versions in the shifted files as plain text (for example with includes()), not as escaped regular expressions.'
  );
}
process.exit(status);
