#!/usr/bin/env bash
# UG-09: a server that runs a project of the last release takes the deploy scripts of this build.
# Usage: ci/deploy-upgrade-e2e.sh <project dir>
# The project was made by the released CLI, without sign-in in its code, is committed, and has its lockfile.
# This script updates it in place with the built CLI. Needs docker, ssh, curl, jq, git and node.
set -euo pipefail

project=${1:?usage: deploy-upgrade-e2e.sh <generated-project-dir>}
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
cli="$here/../cli/dist/index.js"
# shellcheck source=fake-vps/lib.sh
source "$here/fake-vps/lib.sh"
start_vps
cd "$project"

base="http://127.0.0.1:$http_port"
json=(-H 'content-type: application/json')
deploy() { bash scripts/ci-deploy.sh dev "$1"; }
push() {
  local app
  for app in api web; do
    retry 3 docker build -q --label "e2e.tag=$1" -f "apps/$app/Dockerfile" -t "localhost:$registry_port/app-$app:$1" . > /dev/null
    docker push -q "localhost:$registry_port/app-$app:$1" > /dev/null
  done
}
compose_vps() { ssh_vps "cd $DEPLOY_PATH && docker compose -f docker-compose.prod.yml $*"; }
running_tag() { ssh_vps "cd $DEPLOY_PATH && docker inspect --format '{{index .Config.Labels \"e2e.tag\"}}' \$(docker compose -f docker-compose.prod.yml ps -q api)"; }
# The list of the last release is a plain array, the current one a page.
titles() { curl --fail --silent --retry 20 --retry-all-errors --retry-delay 1 "$base/api/items?limit=100" | jq -r '(if type == "array" then . else .items end)[].title'; }
add_item() { curl --fail --silent --output /dev/null "${json[@]}" -d "{\"title\":\"$1\"}" "$base/api/items"; }
has_item() { local all; all=$(titles); grep -qx "$1" <<< "$all" || fail "the item '$1' is gone"; }
healthy() {
  curl --fail --silent "$base/api/health" | jq -e '.status == "ok"' > /dev/null || fail "the api is not healthy"
  curl --fail --silent --output /dev/null "$base/" || fail "the home page is not served"
}
# The accounts that hold a connection of the API to the database.
api_accounts() { compose_vps "exec -T db psql -U app -d app -tAc 'SELECT string_agg(DISTINCT usename, \$\$,\$\$) FROM pg_stat_activity WHERE datname = \$\$app\$\$ AND client_addr IS NOT NULL'"; }

say "deploy the project of the last release"
push old
if deploy old > "$work/noenv.log" 2>&1; then fail "deploy succeeded without .env"; fi
grep -q "missing .env" "$work/noenv.log" || { cat "$work/noenv.log"; fail "missing .env was not what stopped the deploy"; }
ssh_vps "printf 'POSTGRES_PASSWORD=e2e-secret\nDOMAIN=\nDEPLOY_ENV=dev\n' > '$DEPLOY_PATH/.env'"
deploy old
healthy
add_item made-before-the-upgrade
has_item made-before-the-upgrade
[ "$(api_accounts)" = app ] || fail "the last release should connect as the owner of the tables"

say "update the project"
node "$cli" update --yes
git add -A
git commit -qm update
pnpm install --no-frozen-lockfile > "$work/install.log" 2>&1 || { cat "$work/install.log"; fail "pnpm install failed after the update"; }
push new

say "without API_DB_PASSWORD the deploy stops and the old release keeps serving"
if deploy new > "$work/nopw.log" 2>&1; then cat "$work/nopw.log"; fail "deploy succeeded without API_DB_PASSWORD"; fi
grep -q "API_DB_PASSWORD is not set" "$work/nopw.log" || { cat "$work/nopw.log"; fail "the missing API_DB_PASSWORD was not what stopped the deploy"; }
[ "$(running_tag)" = old ] || fail "a refused deploy changed the running release"
healthy
has_item made-before-the-upgrade
# The server already has the new compose file: a backup must still work before the variable is added.
ssh_vps "cd $DEPLOY_PATH && bash scripts/backup.sh" || fail "backup.sh fails before API_DB_PASSWORD is added"

say "with the password the data is kept and the api gets its own account"
ssh_vps "echo API_DB_PASSWORD=e2e-api-password >> '$DEPLOY_PATH/.env'"
deploy new
[ "$(running_tag)" = new ] || fail "the running api image is not the new one"
healthy
has_item made-before-the-upgrade
add_item made-after-the-upgrade
has_item made-after-the-upgrade
[ "$(api_accounts)" = app_api ] || fail "the api does not connect as app_api only"
# Dumps of the last release were readable by every user of the server.
[ -z "$(ssh_vps "find $DEPLOY_PATH/backups -name '*.dump' ! -perm 600")" ] || fail "a dump is still readable by others"

say "rollback to the last release"
ssh_vps "cd $DEPLOY_PATH && bash scripts/rollback.sh"
[ "$(running_tag)" = old ] || fail "the running api image is not the old one after rollback"
healthy
has_item made-before-the-upgrade
has_item made-after-the-upgrade
add_item made-after-the-rollback
has_item made-after-the-rollback
# The compose file stays the new one, so the old image uses the account of the API too.
[ "$(api_accounts)" = app_api ] || fail "after rollback the api does not connect as app_api only"

say "passed"
