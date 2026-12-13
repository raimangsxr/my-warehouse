import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

function collectJavaScriptFiles(directory) {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return collectJavaScriptFiles(path);
    return name.endsWith('.js') ? [path] : [];
  });
}

export function verifyReleaseArtifacts(root, expectedVersion) {
  const generatedVersion = readFileSync(join(root, 'src/app/core/app-version.ts'), 'utf8')
    .match(/export const APP_VERSION\s*=\s*("(?:[^"\\]|\\.)*")\s*;/)?.[1];
  if (!generatedVersion || JSON.parse(generatedVersion) !== expectedVersion) {
    throw new Error(`Frontend source version does not match release tag ${expectedVersion}.`);
  }

  const browserDirectory = join(root, 'dist/my-warehouse/browser');
  const ngswManifest = JSON.parse(readFileSync(join(browserDirectory, 'ngsw.json'), 'utf8'));
  if (ngswManifest.appData?.version !== expectedVersion) {
    throw new Error(
      `Built Service Worker version ${ngswManifest.appData?.version ?? '(missing)'} does not match ${expectedVersion}.`
    );
  }

  const bundles = collectJavaScriptFiles(browserDirectory).map((path) => readFileSync(path, 'utf8'));
  if (!bundles.length) throw new Error('Production frontend bundle was not generated.');
  const bundle = bundles.join('\n');
  if (!bundle.includes(JSON.stringify(expectedVersion))) {
    throw new Error(`Production JavaScript bundle does not contain release version ${expectedVersion}.`);
  }
  if (!bundle.includes('/private-media/') || !bundle.includes('createObjectURL')) {
    throw new Error('Production JavaScript bundle is missing private-media blob loading.');
  }

  return { version: expectedVersion, bundles: bundles.length };
}
