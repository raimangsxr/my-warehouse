import { resolve } from 'node:path';

import { verifyBrowserReleaseArtifacts } from './verify-release-artifacts.mjs';

const [browserDirectory, expectedVersion] = process.argv.slice(2);
if (!browserDirectory || !expectedVersion) {
  throw new Error('Usage: node verify-release-image.mjs <browser-directory> <release-tag>');
}

const report = verifyBrowserReleaseArtifacts(resolve(browserDirectory), expectedVersion);
process.stdout.write(
  `Verified frontend image artifacts: ${report.version} (${report.bundles} JS bundles).\n`
);
