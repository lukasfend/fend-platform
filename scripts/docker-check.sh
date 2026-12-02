#!/bin/sh
# Builds the production image from the committed git contents (HEAD), like Coolify does.
# Untracked or ignored local files cannot hide a broken build this way.
# Usage: scripts/docker-check.sh [extra docker build args...]
#   e.g. scripts/docker-check.sh --network host --build-arg NODE_IMAGE=public.ecr.aws/docker/library/node:22-alpine
set -eu
root=$(git rev-parse --show-toplevel)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git -C "$root" archive HEAD | tar -x -C "$tmp"
echo "docker:check: building $(git -C "$root" rev-parse --short HEAD) from a clean export in $tmp"
docker build -f "$tmp/apps/web/Dockerfile" -t "${DOCKER_CHECK_TAG:-fend-web:check}" "$@" "$tmp"
