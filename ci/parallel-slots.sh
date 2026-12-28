#!/usr/bin/env bash
# Runs two worktrees of a generated project at the same time: tests, browser tests and dev servers, each on the ports
# and the databases of its own slot, then removes both.
# Usage: ci/parallel-slots.sh <scaffolded project dir> <path of the built CLI>
# KEEP=1 leaves the worktrees and their database volumes in place.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/retry.sh"
project=$(cd "$1" && pwd)
cli=$(realpath "$2")
worktrees="$project.wt"
logs=$(mktemp -d)
servers=()

stop_servers() {
  local pid
  for pid in "${servers[@]}"; do
    kill -TERM -- "-$pid" 2>/dev/null || true
  done
  servers=()
}
trap stop_servers EXIT

# Runs a command in both worktrees at once and shows the output of the ones that failed.
both() {
  local name=$1 w failed=0
  shift
  local -A pids=()
  for w in one two; do
    (cd "$worktrees/$w" && "$@") >"$logs/$w-$name.log" 2>&1 &
    pids[$w]=$!
  done
  for w in one two; do
    if ! wait "${pids[$w]}"; then
      echo "== $name failed in $w"
      tail -100 "$logs/$w-$name.log"
      failed=1
    fi
  done
  [ "$failed" = 0 ]
  echo "== $name: both passed"
}

# The status of a request, 000 when nothing answers.
status() { curl -s -o /dev/null -w '%{http_code}' --max-time 20 "$@" || true; }

wait_for() {
  local _
  for _ in $(seq 120); do
    [ "$(status "$1")" = 200 ] && return 0
    sleep 3
  done
  echo "nothing answers on $1"
  tail -100 "$logs"/*-dev.log
  return 1
}

expect() {
  local wanted=$1 got
  shift
  got=$(status "$@")
  [[ $got =~ ^($wanted)$ ]] || { echo "expected $wanted, got $got: ${*: -1}"; return 1; }
}

cd "$project"
node "$cli" add slots --yes
git add -A
git commit -qm 'add slots'

for w in one two; do node "$cli" worktree new "$w"; done
for w in one two; do
  (cd "$worktrees/$w" && pnpm install --no-frozen-lockfile)
done

# Once, before both worktrees start it.
pull_image postgres:17-alpine
both database pnpm db:up
both api-tests pnpm test:e2e
# One after the other: the second takes what it can from the cache the worktrees share.
for w in one two; do (cd "$worktrees/$w" && pnpm build); done
(cd "$worktrees/one" && retry 3 pnpm --filter web exec playwright install ${CI:+--with-deps} chromium)
both browser-tests pnpm e2e

both migrate pnpm db:migrate
for w in one two; do
  (cd "$worktrees/$w" && CI=1 exec setsid pnpm dev) >"$logs/$w-dev.log" 2>&1 &
  servers+=($!)
done
for port in 3010 3020; do wait_for "http://localhost:$port"; done
for port in 3011 3021; do wait_for "http://localhost:$port/api/health"; done
if [ -d apps/mobile ]; then
  for port in 8091 8101; do wait_for "http://localhost:$port/status"; done
fi

# The web app of a slot reaches the API and the database of that slot only.
if grep -q '^auth: self-jwt$' .claude-stack/project.yaml; then
  account='{"email":"slot-one@example.test","password":"slot-check-password"}'
  json=(-H 'content-type: application/json' -d "$account")
  expect '200|201' "${json[@]}" http://localhost:3010/api/auth/register
  expect '200|201' "${json[@]}" http://localhost:3011/api/auth/login
  expect 401 "${json[@]}" http://localhost:3021/api/auth/login
  echo "== the accounts of the slots are separate"
fi
stop_servers

if [ -z "${KEEP:-}" ]; then
  for w in one two; do node "$cli" worktree remove "$w" --yes --force; done
  if docker volume ls --format '{{.Name}}' | grep -E -- "-s[12]_db-data$" | grep -F "$(basename "$project" | tr '[:upper:]' '[:lower:]')-"; then
    echo "remove left a database volume behind"
    exit 1
  fi
  echo "== both worktrees removed"
fi
