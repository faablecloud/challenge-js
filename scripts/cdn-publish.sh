#!/usr/bin/env bash
# Publishes a release on https://challenge.faable.com/v1/api.js. Called by
# semantic-release (successCmd) after the npm publish.
#
# The origin (faablecloud/packages-cdn, package "challenge" under /challenge)
# serves the npm "latest" version and purges Fastly itself when it changes
# (soft purge of "challenge-latest" on POZ01). This script only tells it to
# look now: an authenticated PURGE, retried until the registry returns the new
# version as latest, then checks the public URL. It holds no Fastly secret.
#
# Without this call the origin still picks the release up on its own check,
# within 10 minutes.
#
# Requires: CDN_PURGE_TOKEN, curl, jq.
set -euo pipefail

VERSION="${1:?usage: cdn-publish.sh <version>}"
: "${CDN_PURGE_TOKEN:?CDN_PURGE_TOKEN env var required}"

ORIGIN="https://cookies-cdn-fwbfq.faable.link/challenge"
HOST="https://challenge.faable.com/v1/api.js"

served() {
  curl -sI --max-time 15 "$1" | tr -d '\r' |
    awk -F': ' 'tolower($1)=="x-package-version"{print $2}'
}

# Up to 5 minutes for the registry to return the new version as latest.
fastly=""
for i in $(seq 1 30); do
  res=$(curl -s --max-time 60 -X PURGE -H "Authorization: Bearer $CDN_PURGE_TOKEN" "$ORIGIN/purge" || true)
  latest=$(jq -r '.latest // empty' <<<"$res" 2>/dev/null || true)
  if [ "$latest" = "$VERSION" ]; then
    fastly=$(jq -r '.fastly // empty' <<<"$res" 2>/dev/null || true)
    break
  fi
  sleep 10
done
if [ -z "$fastly" ]; then
  echo "ERROR: origin did not pick up $VERSION in time; it retries on its own every 10 minutes" >&2
  exit 1
fi
echo "Origin serves $VERSION (Fastly: $fastly)"
case "$fastly" in
  purged|unchanged) ;;
  *)
    echo "ERROR: the origin could not purge Fastly ($fastly); it retries every 10 minutes" >&2
    exit 1
    ;;
esac

for i in $(seq 1 12); do
  if [ "$(served "$HOST")" = "$VERSION" ]; then
    echo "Verified: $HOST serves $VERSION"
    exit 0
  fi
  sleep 5
done
echo "ERROR: $HOST does not serve $VERSION a minute after the purge" >&2
exit 1
