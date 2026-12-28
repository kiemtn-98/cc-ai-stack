#!/usr/bin/env bash
# Installs a generated project and runs everything it ships: checks, tests, build, containers and e2e.
# Usage: ci/exercise-project.sh <project dir>
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/retry.sh"
cd "$1"
# A browser test that fails only now and then cannot be reproduced afterwards, so a failing run keeps the trace
# (network, console, DOM) and prints what the page showed.
browser_tests() {
  pnpm e2e --trace=retain-on-failure && return
  find apps/web/test-results -name error-context.md -exec cat {} + || true
  return 1
}
# Docker goes on configuring the network of a new container for a few seconds, and Chromium drops the requests in
# flight when the network of its machine changes (net::ERR_NETWORK_CHANGED): a page then misses scripts and never
# becomes interactive. Wait until no change has been seen for 5 seconds, a minute at most.
settle_network() {
  local _
  for _ in $(seq 12); do
    [ -n "$(timeout 5 ip monitor link address || true)" ] || return 0
  done
}
# The secret scan of its CI must accept the record of the tool, which holds a hash next to names such as "auth".
record=$(mktemp -d)
mkdir "$record/.claude-stack"
cp .claude-stack/managed.json "$record/.claude-stack/"
if [ -f .gitleaks.toml ]; then cp .gitleaks.toml "$record/"; fi
chmod -R a+rX "$record"
pull_image zricethezav/gitleaks:v8.24.3
docker run --rm -v "$record:/repo:ro" -w /repo zricethezav/gitleaks:v8.24.3 detect --source . --no-git --redact --no-banner -v
rm -rf "$record"
cp .env.example .env
pnpm install --no-frozen-lockfile
if [ -f apps/api/mvnw ]; then
  # Maven Central answers 429 now and then; fetch the dependencies before the checks need them.
  retry 3 sh -c 'cd apps/api && sh ./mvnw -B -q dependency:go-offline'
fi
pnpm lint
pnpm typecheck
pnpm test
pnpm build
if [ -f apps/web/nuxt.config.ts ]; then
  # The server build has to come back from the turbo cache, not only its log.
  rm -rf apps/web/.output
  pnpm turbo run build --filter=web | tee build2.log
  grep -q 'FULL TURBO' build2.log
  test -f apps/web/.output/server/index.mjs
  rm build2.log
fi
if [ -d apps/mobile ]; then
  # The second build has to come from the turbo cache. On GitHub Actions turbo groups the
  # logs without a task prefix, so only its summary line can be relied on.
  pnpm turbo run build --filter=mobile | tee build2.log
  grep -q 'FULL TURBO' build2.log
  rm build2.log
  # Expo publishes new patch versions at any time, which says nothing about the change under test.
  # The "expo-versions" job of scaffold-e2e reports outdated pins.
  EXPO_DOCTOR_SKIP_DEPENDENCY_VERSION_CHECK=1 pnpm --filter mobile run doctor
  pull_image rhysd/actionlint:1.7.7
  docker run --rm -v "$PWD:/repo:ro" -w /repo rhysd/actionlint:1.7.7 -color=false
fi
pull_image postgres:17-alpine
pnpm db:up
pnpm test:e2e
retry 3 pnpm --filter web exec playwright install --with-deps chromium
browser_tests
# Only the image build is retried: it downloads from outside, while a failing start is a real failure.
retry 3 docker compose build
docker compose up -d --wait
curl --fail --retry 20 --retry-all-errors --retry-delay 2 http://localhost:3000/api/health
settle_network
E2E_BASE_URL=http://localhost:3000 browser_tests
