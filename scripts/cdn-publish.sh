#!/usr/bin/env bash
# Publishes a release on https://challenge.faable.com/v1/api.js. Called by
# semantic-release (successCmd) after the npm publish.
#
# The origin (faablecloud/cookies-cdn, Faable app "Cookies CDN", package
# "challenge" under /challenge) serves the npm "latest" version, and Fastly
# keeps it until a purge. This script sends the origin an authenticated PURGE
# so it re-checks npm now (retried until the registry returns the new version
# as latest), confirms it serves the new bundle, then soft-purges the Fastly
# surrogate key "challenge-latest" so challenge.faable.com fetches it (stale
# copies stay as a fallback). Same flow as cookies-overlay/scripts/cdn-publish.sh.
#
# If the origin never serves the new version nothing is purged: the CDN keeps
# serving the previous release and the run fails.
#
# Requires: FASTLY_KEY, CDN_PURGE_TOKEN, curl, jq.
set -euo pipefail

VERSION="${1:?usage: cdn-publish.sh <version>}"
: "${FASTLY_KEY:?FASTLY_KEY env var required}"
: "${CDN_PURGE_TOKEN:?CDN_PURGE_TOKEN env var required}"

ORIGIN="https://cookies-cdn-fwbfq.faable.link/challenge"
# The Fastly service of challenge.faable.com (poz01).
FASTLY_API="https://api.fastly.com/service/6uwH9uqm19IqrKiMUy9Ac4"
HOST="https://challenge.faable.com/v1/api.js"

served() {
  curl -sI --max-time 15 "$1" | tr -d '\r' |
    awk -F': ' 'tolower($1)=="x-package-version"{print $2}'
}

# Up to 5 minutes for the registry to return the new version as latest.
live=""
for i in $(seq 1 30); do
  latest=$(curl -s --max-time 60 -X PURGE -H "Authorization: Bearer $CDN_PURGE_TOKEN" \
    "$ORIGIN/purge" | jq -r '.latest // empty' 2>/dev/null || true)
  if [ "$latest" = "$VERSION" ] && [ "$(served "$ORIGIN/dist/api.js")" = "$VERSION" ]; then
    live=1
    break
  fi
  sleep 10
done
if [ -z "$live" ]; then
  echo "ERROR: origin did not serve $VERSION in time; Fastly not purged, challenge.faable.com keeps the previous release" >&2
  exit 1
fi
echo "Origin serves $VERSION"

curl -sf -X POST -H "Fastly-Key: $FASTLY_KEY" -H "Fastly-Soft-Purge: 1" \
  "$FASTLY_API/purge/challenge-latest" > /dev/null
echo "Soft-purged Fastly key: challenge-latest"

# Best-effort public check; never fails the run.
for i in $(seq 1 6); do
  if [ "$(served "$HOST")" = "$VERSION" ]; then
    echo "Verified: $HOST serves $VERSION"
    exit 0
  fi
  sleep 5
done
echo "WARN: could not confirm $VERSION on $HOST from this network"
