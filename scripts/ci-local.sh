#!/usr/bin/env bash
# Runs the CI pipeline (.github/workflows/ci.yml) locally, as GitHub does: on a clean export of a commit,
# with the CI's Node version and an empty npm cache, so that an unpublished or out-of-sync dependency fails here.
# Usage: scripts/ci-local.sh [git-ref]   (default: HEAD; uncommitted changes are not included)
set -euo pipefail

REF="${1:-HEAD}"
NODE_IMAGE="node:24"
ROOT="$(git rev-parse --show-toplevel)"
WORKDIR="$(mktemp -d)"
trap 'rm -rf "$WORKDIR"' EXIT

git -C "$ROOT" archive "$REF" | tar -x -C "$WORKDIR"
echo "CI on $(git -C "$ROOT" rev-parse --short "$REF") with $NODE_IMAGE"

run_job() {
    local name="$1" dir="$2"; shift 2
    echo "::: $name"
    docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -e npm_config_cache=/tmp/npm-cache \
        -v "$WORKDIR:/repo" -w "/repo/$dir" "$NODE_IMAGE" bash -euo pipefail -c "$*"
}

run_job bot bot "npm ci --no-audit --no-fund && npm run typecheck && npm test && npm run build"
run_job web-backend web/backend "npm ci --no-audit --no-fund && npm run typecheck && npm run build"
run_job web-frontend web/frontend "npm ci --no-audit --no-fund && npm run build"
echo "CI OK"
