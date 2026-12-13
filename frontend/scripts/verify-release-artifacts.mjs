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

  return verifyBrowserReleaseArtifacts(join(root, 'dist/my-warehouse/browser'), expectedVersion);
}

export function assertReleaseVersions(expectedVersion, artifactVersions) {
  for (const [artifact, actualVersion] of Object.entries(artifactVersions)) {
    if (actualVersion !== expectedVersion) {
      throw new Error(
        `${artifact} version ${actualVersion ?? '(missing)'} does not match release tag ${expectedVersion}.`
      );
    }
  }
}

export function verifyBrowserReleaseArtifacts(browserDirectory, expectedVersion) {
  const ngswManifest = JSON.parse(readFileSync(join(browserDirectory, 'ngsw.json'), 'utf8'));
  assertReleaseVersions(expectedVersion, { 'Built Service Worker': ngswManifest.appData?.version });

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
