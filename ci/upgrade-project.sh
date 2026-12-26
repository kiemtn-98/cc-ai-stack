#!/usr/bin/env bash
# C-E2E-UPD and C-E2E-ADD: changes a generated project in place, then checks that it works like a fresh one.
# Usage: ci/upgrade-project.sh <case> <preset> <released CLI or ""> <empty work dir>
# The case is one of: update, update-backend, update-no-auth, add, add-auth, add-stack.
# Needs the built CLI, a git identity and the toolchain of the preset.
set -euo pipefail

usage='usage: upgrade-project.sh <case> <preset> <from> <work dir>'
name=${1:?$usage} preset=${2:?$usage} from=${3-} work=${4:?$usage}
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
cli="$here/../cli/dist/index.js"
cd "$work"
commit() { git add -A && git commit -qm "$1"; }
without_auth() {
  sed -i 's/^auth: self-jwt$/auth: none/' "$1/.claude-stack/project.yaml"
  grep -q '^auth: none$' "$1/.claude-stack/project.yaml"
}
no_auth_trace() {
  if git grep -nE 'JWT_SECRET|AUTH_REGISTRATION|require_jwt_secret' -- . ':!.claude-stack'; then echo "update added sign-in"; exit 1; fi
}
# The code and the migrations of a project are its own: "update" changes nothing under apps/ but the tracked files.
no_code_change() {
  git add -A
  local changed
  changed=$(git diff --cached --name-only "$scaffolded" -- apps ':(exclude)apps/*/Dockerfile' ':(exclude)apps/*/turbo.json' \
    ':(exclude)apps/*/nginx.conf' ':(exclude)apps/*/.env*.example' ':(exclude)apps/*/mvnw*' ':(exclude)apps/*/.mvn/wrapper')
  if [ -n "$changed" ]; then printf 'update changed code:\n%s\n' "$changed"; exit 1; fi
}
# Tracked files that no generator makes have to match a project of this build.
same_as_fresh() {
  node "$cli" init ../fresh/app --preset "$preset" --yes --lang en
  # "update" adds no sign-in to a project that was scaffolded without it.
  without_auth ../fresh/app
  node "$cli" scaffold --dir ../fresh/app
  local path
  # The list follows "tracked" in cli/assets/stacks/ownership.json, for what these presets generate.
  for path in .github .gitleaks.toml .dockerignore scripts Caddyfile docker-compose.yml docker-compose.prod.yml turbo.json \
    .env.example .env.prod.example docs/runbook-deploy.md apps/*/Dockerfile apps/*/turbo.json apps/api/mvnw*; do
    # A pattern that matches nothing stays as it is: only the Spring project has a Maven wrapper.
    if [ ! -e "$path" ] && [ ! -e "../fresh/app/$path" ]; then continue; fi
    diff -r "$path" "../fresh/app/$path"
  done
}

old=(node "$cli")
if [ -n "$from" ]; then old=(npx -y "$from"); fi
"${old[@]}" init app --preset "$preset" --yes --lang en
cd app
case $name in add-auth | add-stack) without_auth . ;; esac
"${old[@]}" scaffold
commit scaffold
scaffolded=$(git rev-parse HEAD)

case $name in
  update)
    node "$cli" update --yes
    no_code_change
    same_as_fresh
    ;;
  update-backend)
    node "$cli" update --yes
    no_code_change
    no_auth_trace
    same_as_fresh
    ;;
  update-no-auth)
    node "$cli" update --yes
    no_code_change
    if [ -n "$(git status --porcelain)" ]; then commit update; fi
    no_auth_trace
    test ! -e apps/api/src/auth
    if node "$cli" add auth self-jwt --yes > ../refused.log 2>&1; then cat ../refused.log; echo "add auth was not refused"; exit 1; fi
    cat ../refused.log
    grep -q 'apps/api/src/auth/auth.module.ts' ../refused.log
    test -z "$(git status --porcelain)"
    # Nothing about the old project itself is under test here: the "update" case updates one and runs it.
    exit 0
    ;;
  add)
    node "$cli" add sentry --yes --no-branch
    commit 'add sentry'
    node "$cli" add mobile expo --yes --no-branch
    ;;
  add-auth)
    node "$cli" add auth self-jwt --yes --no-branch
    grep -q 'JWT_SECRET' .env.example
    ;;
  add-stack)
    node "$cli" add auth self-jwt --yes --no-branch
    grep -q 'JWT_SECRET' .env.example
    commit 'add auth'
    node "$cli" add sentry --yes --no-branch
    commit 'add sentry'
    node "$cli" add mobile expo --yes --no-branch
    ;;
  *)
    echo "unknown case: $name" >&2
    exit 2
    ;;
esac
bash "$here/exercise-project.sh" "$PWD"
