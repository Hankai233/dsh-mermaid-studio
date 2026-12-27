import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';

const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const lock = JSON.parse(await readFile(new URL('../package-lock.json', import.meta.url), 'utf8'));

// Retain the minimum supported version without blocking future DSH releases.
test('DSH compatibility has only a minimum version and the lockfile agrees', () => {
  assert.equal(manifest.engines.dsh, '>=0.2.1-rc.2');
  assert.equal(lock.packages[''].engines.dsh, manifest.engines.dsh);
});

// Exercise DSH's own semver evaluator when an official app-boot installation
// is available: its includePrerelease semantics differ from semver defaults.
// DSH_APP_BOOT_ENTRY should point to that package's lib/index.js.
const appBootEntry = process.env.DSH_APP_BOOT_ENTRY;
test('official DSH compatibility evaluator accepts newer hosts and rejects versions below the minimum', {
  skip: !appBootEntry && 'set DSH_APP_BOOT_ENTRY to run against an installed DSH app-boot package'
}, async () => {
  const { evaluatePluginCompatibility } = await import(pathToFileURL(path.resolve(appBootEntry)).href);
  for (const host of ['0.2.1-rc.2', '0.3.0-rc.4', '0.3.0-rc.5', '0.4.0-alpha.1', '0.4.0-alpha.2', '0.4.0-alpha.3', '0.4.0-rc.1', '0.4.0-rc.2', '0.4.0', '0.5.0', '1.0.0-alpha.1', '1.0.0', '2.0.0']) {
    assert.equal(evaluatePluginCompatibility(manifest, {}, host), undefined, host);
  }
  for (const host of ['0.2.0', '0.2.1-alpha.1', '0.2.1-rc.1']) {
    const issue = evaluatePluginCompatibility(manifest, {}, host);
    assert.equal(issue?.requirements['engines.dsh'], manifest.engines.dsh, host);
  }
});
