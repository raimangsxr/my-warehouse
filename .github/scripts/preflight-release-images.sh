#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -ne 3 ]; then
  echo "Usage: preflight-release-images.sh <backend-image-ref> <frontend-image-ref> <release-tag>" >&2
  exit 2
fi

backend_image_ref="$1"
frontend_image_ref="$2"
release_tag="$3"
backend_container_name="release-version-backend-$$"
frontend_container_id=""
frontend_artifacts_dir="$(mktemp -d)"

cleanup() {
  docker rm --force "$backend_container_name" >/dev/null 2>&1 || true
  if [ -n "$frontend_container_id" ]; then
    docker rm --force "$frontend_container_id" >/dev/null 2>&1 || true
  fi
  rm -rf "$frontend_artifacts_dir"
}
trap cleanup EXIT

backend_image_version="$(docker image inspect --format='{{ index .Config.Labels "org.opencontainers.image.version" }}' "$backend_image_ref")"
frontend_image_version="$(docker image inspect --format='{{ index .Config.Labels "org.opencontainers.image.version" }}' "$frontend_image_ref")"

docker run --detach \
  --name "$backend_container_name" \
  --publish 127.0.0.1::8000 \
  "$backend_image_ref" >/dev/null
backend_host_port="$(docker port "$backend_container_name" 8000/tcp | sed 's/.*://')"

backend_response=""
for attempt in $(seq 1 30); do
  if backend_response="$(curl --silent --fail "http://127.0.0.1:$backend_host_port/version" 2>/dev/null)"; then
    break
  fi
  sleep 1
done
if [ -z "$backend_response" ]; then
  docker logs "$backend_container_name"
  echo "Backend image did not return GET /version during preflight." >&2
  exit 1
fi

backend_runtime_version="$(printf '%s' "$backend_response" | node -e 'process.stdout.write(JSON.parse(require("node:fs").readFileSync(0, "utf8")).version ?? "")')"
node --input-type=module - "$release_tag" "$backend_runtime_version" "$backend_image_version" "$frontend_image_version" <<'NODE'
import { assertReleaseVersions } from './frontend/scripts/verify-release-artifacts.mjs';

const [expected, backendRuntime, backendLabel, frontendLabel] = process.argv.slice(2);
assertReleaseVersions(expected, {
  'backend GET /version': backendRuntime,
  'backend OCI label': backendLabel,
  'frontend OCI label': frontendLabel,
});
NODE

frontend_container_id="$(docker create "$frontend_image_ref")"
docker cp "$frontend_container_id:/usr/share/nginx/html/." "$frontend_artifacts_dir"
docker rm "$frontend_container_id" >/dev/null
frontend_container_id=""
node frontend/scripts/verify-release-image.mjs "$frontend_artifacts_dir" "$release_tag"

printf 'Verified backend image runtime and OCI versions: %s\n' "$release_tag"
