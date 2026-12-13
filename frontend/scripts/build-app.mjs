import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

import { verifyReleaseArtifacts } from './verify-release-artifacts.mjs';
import { writeAppVersion } from './write-app-version.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const appVersionPath = join(root, 'src/app/core/app-version.ts');
const ngswConfigPath = join(root, 'ngsw-config.json');
const originalAppVersion = readFileSync(appVersionPath, 'utf8');
const originalNgswConfig = readFileSync(ngswConfigPath, 'utf8');
const packageJson = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const requestedArgs = process.argv.slice(2);
const configArgumentIndex = requestedArgs.findIndex((argument) => argument === '--configuration');
const inlineConfigArgument = requestedArgs.find((argument) => argument.startsWith('--configuration='));
const configuration = inlineConfigArgument?.split('=', 2)[1]
  ?? (configArgumentIndex >= 0 ? requestedArgs[configArgumentIndex + 1] : undefined)
  ?? process.env.BUILD_CONFIGURATION
  ?? 'production';
const angularCli = join(root, 'node_modules/@angular/cli/bin/ng.js');

try {
  const releaseTag = process.env.APP_VERSION ?? packageJson.version;
  const version = writeAppVersion(root, releaseTag);
  const cliArgs = ['build', ...requestedArgs];
  if (!inlineConfigArgument && configArgumentIndex < 0) cliArgs.push('--configuration', configuration);

  const result = spawnSync(process.execPath, [angularCli, ...cliArgs], { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Angular build failed with exit code ${result.status ?? 'unknown'}.`);

  if (configuration === 'production') {
    const report = verifyReleaseArtifacts(root, version);
    process.stdout.write(`Verified production release artifacts: ${report.version} (${report.bundles} JS bundles).\n`);
  }
} finally {
  writeFileSync(appVersionPath, originalAppVersion);
  writeFileSync(ngswConfigPath, originalNgswConfig);
}
