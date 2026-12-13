import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function writeAppVersion(root, releaseTag) {
  const packageJson = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const version = (releaseTag ?? packageJson.version ?? '').trim();
  if (!version) {
    throw new Error('APP_VERSION or package.json version must be set before building the frontend.');
  }

  writeFileSync(
    join(root, 'src/app/core/app-version.ts'),
    `/** Injected at image build time. Local dev and tests use the checked-in default. */\nexport const APP_VERSION = ${JSON.stringify(version)};\n`
  );

  const ngswConfigPath = join(root, 'ngsw-config.json');
  const ngswConfig = JSON.parse(readFileSync(ngswConfigPath, 'utf8'));
  ngswConfig.appData = { ...(ngswConfig.appData ?? {}), version };
  writeFileSync(ngswConfigPath, `${JSON.stringify(ngswConfig, null, 2)}\n`);

  return version;
}
