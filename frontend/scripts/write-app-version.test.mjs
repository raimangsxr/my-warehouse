import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { writeAppVersion } from './write-app-version.mjs';

function createFixture() {
  const root = mkdtempSync(join(tmpdir(), 'my-warehouse-release-version-'));
  mkdirSync(join(root, 'src/app/core'), { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify({ version: '0.3.6' }));
  writeFileSync(join(root, 'ngsw-config.json'), JSON.stringify({ appData: { version: 'old', channel: 'stable' } }));
  writeFileSync(join(root, 'src/app/core/app-version.ts'), 'export const APP_VERSION = "old";\n');
  return root;
}

test('writes the exact release tag into the frontend bundle source and Service Worker config', () => {
  const root = createFixture();
  try {
    assert.equal(writeAppVersion(root, 'v0.3.6'), 'v0.3.6');
    assert.match(readFileSync(join(root, 'src/app/core/app-version.ts'), 'utf8'), /APP_VERSION = "v0\.3\.6"/);
    const config = JSON.parse(readFileSync(join(root, 'ngsw-config.json'), 'utf8'));
    assert.deepEqual(config.appData, { version: 'v0.3.6', channel: 'stable' });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('uses the frontend package version when no release tag is supplied', () => {
  const root = createFixture();
  try {
    assert.equal(writeAppVersion(root), '0.3.6');
    const config = JSON.parse(readFileSync(join(root, 'ngsw-config.json'), 'utf8'));
    assert.equal(config.appData.version, '0.3.6');
    assert.match(readFileSync(join(root, 'src/app/core/app-version.ts'), 'utf8'), /APP_VERSION = "0\.3\.6"/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
