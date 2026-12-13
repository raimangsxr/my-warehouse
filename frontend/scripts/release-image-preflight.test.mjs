import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';

import {
  assertReleaseVersions,
  verifyBrowserReleaseArtifacts,
} from './verify-release-artifacts.mjs';

function createBrowserFixture(version, bundleVersion = version) {
  const root = mkdtempSync(join(tmpdir(), 'my-warehouse-release-image-'));
  mkdirSync(root, { recursive: true });
  writeFileSync(join(root, 'ngsw.json'), JSON.stringify({ appData: { version } }));
  writeFileSync(
    join(root, 'main.js'),
    `const APP_VERSION=${JSON.stringify(bundleVersion)};const image='/private-media/';createObjectURL(image);`
  );
  return root;
}

test('preflight accepts matching runtime and OCI versions', () => {
  assert.doesNotThrow(() => assertReleaseVersions('0.9.1', {
    'backend GET /version': '0.9.1',
    'backend OCI label': '0.9.1',
    'frontend OCI label': '0.9.1',
  }));
});

test('preflight rejects a discrepant artifact version', () => {
  assert.throws(
    () => assertReleaseVersions('0.9.1', { 'backend GET /version': '0.9.2' }),
    /backend GET \/version version 0\.9\.2 does not match release tag 0\.9\.1/
  );
});

test('frontend image artifacts pass when bundle and Service Worker use the release tag', () => {
  const root = createBrowserFixture('0.9.1');
  try {
    assert.deepEqual(verifyBrowserReleaseArtifacts(root, '0.9.1'), { version: '0.9.1', bundles: 1 });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('frontend image artifacts fail when the Service Worker version differs', () => {
  const root = createBrowserFixture('0.9.2');
  try {
    assert.throws(
      () => verifyBrowserReleaseArtifacts(root, '0.9.1'),
      /Built Service Worker version 0\.9\.2 does not match release tag 0\.9\.1/
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('frontend image artifacts fail when a bundle does not contain the release tag', () => {
  const root = createBrowserFixture('0.9.1', '0.9.2');
  try {
    assert.throws(
      () => verifyBrowserReleaseArtifacts(root, '0.9.1'),
      /Production JavaScript bundle does not contain release version 0\.9\.1/
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('release workflow gates all image pushes behind the preflight', () => {
  const workflow = readFileSync(join(process.cwd(), '../.github/workflows/release-images.yml'), 'utf8');
  const preflightScript = readFileSync(join(process.cwd(), '../.github/scripts/preflight-release-images.sh'), 'utf8');
  const preflightIndex = workflow.indexOf('- name: Verify release images before publishing');
  const pushIndex = workflow.indexOf('- name: Push validated release images');
  const artifactIndex = workflow.indexOf('- name: Publish release tag artifact');

  assert.ok(preflightIndex >= 0 && pushIndex > preflightIndex && artifactIndex > pushIndex);
  assert.ok(workflow.includes('.github/scripts/preflight-release-images.sh'));
  assert.ok(preflightScript.includes('assertReleaseVersions(expected, {'));
  assert.ok(!workflow.slice(preflightIndex, pushIndex).includes('continue-on-error: true'));
  assert.ok(!/^\s+push: true\s*$/m.test(workflow));
});
