import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const repoRoot = join(process.cwd(), '..');

test('release workflow builds frontend and backend images with the release tag', () => {
  const workflow = readFileSync(join(repoRoot, '.github/workflows/release-images.yml'), 'utf8');
  const releaseTagExpression = '${{ github.event.release.tag_name }}';
  for (const image of ['BACKEND_IMAGE', 'FRONTEND_IMAGE']) {
    assert.ok(workflow.includes('${{ env.' + image + ' }}:' + releaseTagExpression));
    assert.ok(workflow.includes('${{ env.' + image + ' }}:latest'));
  }
  assert.equal(
    workflow.match(/APP_VERSION=\$\{\{ github\.event\.release\.tag_name \}\}/g)?.length,
    2,
  );
  assert.equal(
    workflow.match(/org\.opencontainers\.image\.version=\$\{\{ github\.event\.release\.tag_name \}\}/g)?.length,
    2,
  );
  assert.ok(workflow.includes('echo "${{ github.event.release.tag_name }}" > release-info/tag.txt'));

  const backendDockerfile = readFileSync(join(repoRoot, 'backend/Dockerfile'), 'utf8');
  assert.ok(backendDockerfile.includes('ARG APP_VERSION=dev'));
  assert.ok(backendDockerfile.includes('APP_VERSION=${APP_VERSION}'));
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

  assert.equal(new Set(tags).size, 1, 'checked-in deployment manifests must use one local image tag');
});

test('manifest bump updates medication expiry CronJob with the release backend image', () => {
  const workflow = readFileSync(join(repoRoot, '.github/workflows/bump-app.yml'), 'utf8');
  const target = workflow
    .split('\n')
    .find((line) => line.includes('root / "medication-expiry-cronjob.yaml"'));

  assert.ok(target, 'CronJob manifest must be included among bump targets');
  assert.ok(target.includes('BACKEND_IMAGE'), 'CronJob must match the backend image repository');
  assert.ok(
    target.includes('f"image: {BACKEND}"'),
    'CronJob must use the release backend image reference',
  );
});
