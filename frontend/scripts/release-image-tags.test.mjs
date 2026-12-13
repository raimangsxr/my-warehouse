import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const frontendRoot = process.cwd();
const repoRoot = join(frontendRoot, '..');

test('release workflow builds frontend and backend images with the release tag', () => {
  const workflow = readFileSync(join(repoRoot, '.github/workflows/release-images.yml'), 'utf8');
  assert.ok(workflow.includes('${{ env.BACKEND_IMAGE }}:${{ github.event.release.tag_name }}'));
  assert.ok(workflow.includes('${{ env.FRONTEND_IMAGE }}:${{ github.event.release.tag_name }}'));
  assert.ok(workflow.includes('APP_VERSION=${{ github.event.release.tag_name }}'));
  assert.ok(workflow.includes('echo "${{ github.event.release.tag_name }}" > release-info/tag.txt'));
});

test('manifest bump carries one unchanged release tag into frontend, backend, and migration images', () => {
  const workflow = readFileSync(join(repoRoot, '.github/workflows/bump-app.yml'), 'utf8');
  assert.ok(workflow.includes('VERSION="${RAW}"'));
  assert.ok(workflow.includes('V=${{ steps.tag.outputs.version }}'));
  assert.ok(workflow.includes('backend=${OWNER}/${BACKEND_IMAGE}:${V}'));
  assert.ok(workflow.includes('frontend=${OWNER}/${FRONTEND_IMAGE}:${V}'));
  assert.ok(workflow.includes('BACKEND: ${{ steps.img.outputs.backend }}'));
  assert.ok(workflow.includes('root / "migration-job.yaml"'));
  assert.ok(workflow.includes('BACKEND_IMAGE}:.*",  f"image: {BACKEND}"'));

  const manifests = ['frontend.yaml', 'backend.yaml', 'migration-job.yaml'].map((name) =>
    readFileSync(join(repoRoot, 'deploy/k8s', name), 'utf8')
  );
  const tags = manifests.map((manifest) => manifest.match(/image:\s+rromani\/my-warehouse-(?:frontend|backend):([^\s]+)/)?.[1]);
  assert.ok(tags.every(Boolean), 'all three deployment manifests must pin an image tag');

  const packageVersion = JSON.parse(readFileSync(join(frontendRoot, 'package.json'), 'utf8')).version;
  const appDataVersion = JSON.parse(readFileSync(join(frontendRoot, 'ngsw-config.json'), 'utf8')).appData.version;
  assert.equal(new Set([...tags, packageVersion, appDataVersion]).size, 1);
});
