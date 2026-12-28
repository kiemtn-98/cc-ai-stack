#!/usr/bin/env bash
# A5b: deploys a freshly generated project to a fake VPS with the project's own scripts.
# Usage: ci/deploy-e2e.sh <generated-project-dir>
# Needs docker, ssh, curl and jq. The project must have its lockfile (pnpm install) so its Dockerfiles build.
# Every container and network it makes is named cc-e2e-* and removed on exit.
set -euo pipefail

project=${1:?usage: deploy-e2e.sh <generated-project-dir>}
# shellcheck source=fake-vps/lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/fake-vps/lib.sh"
start_vps

say "build and push two tags"
cd "$project"
project_dir=$PWD
for app in api web; do
  # The label makes t1 and t2 different images, so a rollback can be told apart from a no-op.
  for tag in t1 t2; do
    retry 3 docker build -q --label "e2e.tag=$tag" -f "apps/$app/Dockerfile" -t "localhost:$registry_port/app-$app:$tag" . > /dev/null
  done
  docker push -q "localhost:$registry_port/app-$app:t1" > /dev/null
  docker push -q "localhost:$registry_port/app-$app:t2" > /dev/null
done

deploy() { bash scripts/ci-deploy.sh dev "$1"; }
base="http://127.0.0.1:$http_port"
# With the auth module the items need a sign-in. The account is made on whichever server the request reaches.
auth=false
if grep -q '^JWT_SECRET=' .env.prod.example; then auth=true; fi
jwt_line=''
if [ "$auth" = true ]; then jwt_line="JWT_SECRET=$(openssl rand -hex 32)"; fi
account='{"email":"deploy@example.test","password":"e2e-password-1234"}'
json=(-H 'content-type: application/json')
# signed <curl arguments>: curl --fail --silent, signed in when the project asks for it.
signed() {
  if [ "$auth" = true ]; then
    curl --silent --output /dev/null "${json[@]}" -d "$account" "$base/api/auth/register" || true
    curl --fail --silent --retry 20 --retry-all-errors --retry-delay 1 --output /dev/null --cookie-jar "$work/cookies" "${json[@]}" -d "$account" "$base/api/auth/login"
    curl --fail --silent --cookie "$work/cookies" "$@"
  else
    curl --fail --silent "$@"
  fi
}
items() { signed "$base/api/items?limit=100" | jq '.items | length'; }

say "a wrong host key must stop the deploy"
ssh-keygen -q -t ed25519 -N '' -f "$work/other"
wrong_hosts="[127.0.0.1]:$ssh_port $(cut -d' ' -f1,2 "$work/other.pub")"
if SSH_KNOWN_HOSTS="$wrong_hosts" deploy t1 > "$work/badhost.log" 2>&1; then
  fail "deploy succeeded with a wrong host key"
fi
grep -qi 'host key verification failed' "$work/badhost.log" || { cat "$work/badhost.log"; fail "wrong host key was not what stopped the deploy"; }

say "the first deploy needs the .env the user creates by hand"
if deploy t1 > "$work/noenv.log" 2>&1; then fail "deploy succeeded without .env"; fi
grep -q "missing .env" "$work/noenv.log" || { cat "$work/noenv.log"; fail "missing .env was not what stopped the deploy"; }
# The error tells the user to copy the example, so the example must have been uploaded.
ssh_vps "test -f '$DEPLOY_PATH/.env.prod.example'" || fail ".env.prod.example was not copied to the server"
ssh_vps "printf 'POSTGRES_PASSWORD=e2e-secret\nDOMAIN=\nBACKUP_KEEP=2\n' > '$DEPLOY_PATH/.env'"

say "the server must name its environment, and refuses another one before anything starts"
if deploy t1 > "$work/noname.log" 2>&1; then fail "deploy succeeded without DEPLOY_ENV"; fi
grep -q "DEPLOY_ENV is not set" "$work/noname.log" || { cat "$work/noname.log"; fail "the missing DEPLOY_ENV was not what stopped the deploy"; }
ssh_vps "echo DEPLOY_ENV=dev >> '$DEPLOY_PATH/.env'"
if bash scripts/ci-deploy.sh prod t1 > "$work/wrongenv.log" 2>&1; then fail "a prod deploy succeeded on the dev server"; fi
grep -q "this server is 'dev'" "$work/wrongenv.log" || { cat "$work/wrongenv.log"; fail "the wrong environment was not what stopped the deploy"; }
# Assigned first, so a failing ssh stops the script instead of looking like "no containers".
started=$(ssh_vps "docker ps -aq")
[ -z "$started" ] || fail "a refused deploy started containers"

# DR-03: without the password of the API account, nothing is started.
if deploy t1 > "$work/nopw.log" 2>&1; then fail "deploy succeeded without API_DB_PASSWORD"; fi
grep -q "API_DB_PASSWORD is not set" "$work/nopw.log" || { cat "$work/nopw.log"; fail "the missing API_DB_PASSWORD was not what stopped the deploy"; }
[ -z "$(ssh_vps "docker ps -aq")" ] || fail "a refused deploy started containers"
api_password=e2e-api-first
ssh_vps "echo API_DB_PASSWORD=$api_password >> '$DEPLOY_PATH/.env'"

if [ "$auth" = true ]; then
  # C-E2E-VPS: without the secret that signs the tokens, nothing is started either.
  if deploy t1 > "$work/nojwt.log" 2>&1; then fail "deploy succeeded without JWT_SECRET"; fi
  grep -q "JWT_SECRET is not set" "$work/nojwt.log" || { cat "$work/nojwt.log"; fail "the missing JWT_SECRET was not what stopped the deploy"; }
  [ -z "$(ssh_vps "docker ps -aq")" ] || fail "a refused deploy started containers"
  ssh_vps "echo $jwt_line >> '$DEPLOY_PATH/.env'"
fi

env_sum=$(ssh_vps "md5sum < '$DEPLOY_PATH/.env'")
running_tag() { ssh_vps "cd $DEPLOY_PATH && docker inspect --format '{{index .Config.Labels \"e2e.tag\"}}' \$(docker compose -f docker-compose.prod.yml ps -q api)"; }

# One value from the production database.
sql() { ssh_vps "cd $DEPLOY_PATH && docker compose -f docker-compose.prod.yml exec -T db psql -U app -d app -tAc '$1'"; }
# The newest applied migration; the table differs per backend (Alembic, Flyway, goose or Prisma).
# Alembic, Flyway and goose run a migration in one transaction on PostgreSQL, so a failed one leaves nothing behind.
transactional=false
if [ -f apps/api/alembic.ini ]; then
  transactional=true
  applied_migration() { sql 'SELECT version_num FROM alembic_version'; }
elif [ -f apps/api/pom.xml ]; then
  transactional=true
  applied_migration() { sql 'SELECT version FROM flyway_schema_history WHERE success ORDER BY installed_rank DESC LIMIT 1'; }
elif [ -f apps/api/go.mod ]; then
  transactional=true
  applied_migration() { sql 'SELECT version_id FROM goose_db_version WHERE is_applied ORDER BY id DESC LIMIT 1'; }
else
  applied_migration() { sql 'SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1'; }
fi
# One command as the account of the API, over the network so that the password is really checked.
api_sql() { ssh_vps "cd $DEPLOY_PATH && docker compose -f docker-compose.prod.yml exec -T -e PGPASSWORD=$api_password db psql -h db -U app_api -d app -v ON_ERROR_STOP=1 -tAc '$1'" 2>&1; }
refused() {
  local out
  if out=$(api_sql "$1"); then fail "app_api may run: $1"; fi
  grep -qE 'permission denied|must be owner|must be superuser|must have|Only roles with' <<< "$out" || fail "$1 failed for another reason: $out"
}
# The API holds a pool of connections, all as its own account, and none as the owner.
api_uses_own_account() {
  items > /dev/null
  [ "$(sql "SELECT string_agg(DISTINCT usename, \$\$,\$\$) FROM pg_stat_activity WHERE datname = \$\$app\$\$ AND client_addr IS NOT NULL")" = app_api ] \
    || fail "the api does not connect as app_api only"
}
newest_dump() { ssh_vps "ls -1t $DEPLOY_PATH/backups/*.dump | head -n 1"; }

say "deploy t1: backup, migration, health through the proxy and the home page"
deploy t1
[ "$(running_tag)" = t1 ] || fail "the running api image is not t1"
curl --fail --silent "$base/api/health" | jq -e '.status == "ok"' > /dev/null
curl --fail --silent --output /dev/null "$base/"
signed -X POST "${json[@]}" -d '{"title":"e2e-keep-me"}' "$base/api/items" > /dev/null

# RT-19
if grep -q '^    - realtime$' .claude-stack/project.yaml; then
  say "a change reaches an open stream through the proxy at once, compression and all"
  items > /dev/null
  who=()
  if [ "$auth" = true ]; then who=(--cookie "$work/cookies"); fi
  curl --silent --no-buffer --compressed --max-time 30 "${who[@]}" "$base/api/events" > "$work/events.txt" &
  stream=$!
  # arrived <line> <tenths of a second>
  arrived() {
    for _ in $(seq 1 "$2"); do
      if grep -q "$1" "$work/events.txt"; then return 0; fi
      sleep 0.1
    done
    return 1
  }
  arrived 'connected' 100 || fail "the stream did not open through the proxy"
  # The listening connection of the API is made with the first stream.
  arrived '^data: *\*' 100 || fail "the api did not start to listen"
  signed -X POST "${json[@]}" -d '{"title":"e2e-live"}' "$base/api/items" > /dev/null
  arrived '^data: *items' 30 || { cat "$work/events.txt"; fail "the change did not come through the proxy within 3 seconds"; }
  kill "$stream" 2> /dev/null || true
  wait "$stream" 2> /dev/null || true
fi
if [ "$auth" = true ]; then
  [ "$(curl --silent --output /dev/null --write-out '%{http_code}' "$base/api/items")" = 401 ] || fail "the items are open without a sign-in"
  # C-API-20: a server without a domain serves plain HTTP, so its cookies must not be "Secure".
  cookies=$(curl --fail --silent --dump-header - --output /dev/null "${json[@]}" -d "$account" "$base/api/auth/login" | grep -i '^set-cookie:')
  [ "$(grep -c . <<< "$cookies")" = 2 ] || fail "sign-in does not set two cookies"
  ! grep -qi 'secure' <<< "$cookies" || fail "a cookie is Secure over plain HTTP"
  # C-API-19: the proxy says which address is asking; what the caller claims changes nothing.
  status=''
  for i in $(seq 1 11); do
    status=$(curl --silent --output /dev/null --write-out '%{http_code}' "${json[@]}" -H "X-Forwarded-For: 10.9.0.$i" \
      -d '{"email":"guess@example.test","password":"wrong-password"}' "$base/api/auth/login")
  done
  [ "$status" = 429 ] || fail "a made-up X-Forwarded-For avoids the limit on sign-in attempts (last answer $status)"
fi
# LG-05: a request leaves one JSON line in the log of the api container, with the id it was given.
request_id="deploy-e2e-$$"
signed --dump-header - --output /dev/null -H "X-Request-Id: $request_id" "$base/api/items" \
  | tr -d '\r' | grep -iqx "x-request-id: $request_id"
ssh_vps "cd $DEPLOY_PATH && docker compose -f docker-compose.prod.yml logs --no-log-prefix api" \
  | grep -F "$request_id" | jq -es 'length == 1 and .[0].path == "/api/items" and .[0].status == 200' > /dev/null
# HD-01, HD-02: each security header once on a page and on the API, and no HSTS without a DOMAIN.
for path in / /api/health; do
  headers=$(curl --fail --silent --dump-header - --output /dev/null "$base$path" | tr -d '\r')
  for name in content-security-policy x-content-type-options referrer-policy; do
    [ "$(grep -ci "^$name:" <<< "$headers")" = 1 ] || fail "$path does not send $name exactly once"
  done
  ! grep -qi '^strict-transport-security:' <<< "$headers" || fail "$path sends HSTS over plain HTTP"
done
before=$(items); [ "$before" -ge 1 ] || fail "seed record was not stored"
# ST-09: only for a project with uploaded files. One file is uploaded now and has to survive deploys and rollbacks.
storage=false
if grep -q 'files-data' docker-compose.prod.yml; then storage=true; fi
if [ "$storage" = true ]; then
  printf '%%PDF-1.7 deploy-e2e %s\n' "$(date +%s)" > "$work/upload.pdf"
  signed -X POST -H 'content-type: application/octet-stream' --data-binary "@$work/upload.pdf" "$base/api/files?name=a.pdf" > "$work/uploaded.json" \
    || fail "the upload through the proxy failed"
  content="$base/api/files/$(jq .id "$work/uploaded.json")/content"
fi
# same_file <after what>: the uploaded file still downloads byte for byte.
same_file() {
  [ "$storage" = true ] || return 0
  signed --retry 20 --retry-all-errors --retry-delay 2 "$content" > "$work/download.pdf" || fail "the file cannot be downloaded after $1"
  cmp "$work/upload.pdf" "$work/download.pdf" || fail "the file differs after $1"
}
same_file "the upload"
say "the API runs as an account that only reads and writes rows"
api_uses_own_account
[ "$(sql "SELECT rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls FROM pg_roles WHERE rolname = \$\$app_api\$\$")" = f ] || fail "app_api has a special right"
refused "CREATE TABLE e2e_no (id int)"
refused "CREATE SCHEMA e2e_no"
refused "CREATE ROLE e2e_no"
# The name of the sample table differs per backend ("Item" with Prisma).
items_table=$(sql "SELECT quote_ident(tablename) FROM pg_tables WHERE schemaname = \$\$public\$\$ AND tablename ILIKE \$\$item%\$\$")
[ -n "$items_table" ] || fail "found no table of items"
refused "DROP TABLE $items_table"
refused "TRUNCATE $items_table"
refused "COPY $items_table TO PROGRAM \$\$true\$\$"
refused "SELECT pg_read_file(\$\$/etc/hostname\$\$)"
[ -n "$(newest_dump)" ] || fail "no backup was taken before the first migration"
migration=$(applied_migration); [ -n "$migration" ] || fail "no migration was applied"

say "deploy t1 again: idempotent, data kept"
deploy t1
[ "$(items)" = "$before" ] || fail "records changed after redeploying the same tag"

# write_migration <name> <number> <previous alembic revision> <statement>...
write_migration() {
  local name=$1 number=$2 down=$3 path statement; shift 3
  if [ -f apps/api/alembic.ini ]; then
    path=apps/api/migrations/versions/${number}_$name.py
    printf '%s\n' 'from alembic import op' "revision = \"$number\"" "down_revision = \"$down\"" 'def upgrade() -> None:' > "$path"
    for statement in "$@"; do printf '    op.execute("%s")\n' "$statement" >> "$path"; done
  elif [ -f apps/api/pom.xml ]; then
    path=apps/api/src/main/resources/db/migration/V${number}__$name.sql
    printf '%s;\n' "$@" > "$path"
  elif [ -f apps/api/go.mod ]; then
    path=apps/api/migrations/0${number}_$name.sql
    { echo '-- +goose Up'; printf '%s;\n' "$@"; } > "$path"
  else
    path=apps/api/prisma/migrations/9999999999${number}_$name/migration.sql
    mkdir -p "$(dirname "$path")"
    printf '%s;\n' "$@" > "$path"
  fi
  written=$path
}
remove_migration() { if [ "${1##*/}" = migration.sql ]; then rm -r "$(dirname "$1")"; else rm "$1"; fi; }

# t2 adds tables: in the default schema, in a new one, and one the migration keeps append-only.
write_migration e2e_added 9998 "$migration" \
  'CREATE TABLE e2e_added (id serial PRIMARY KEY, note text)' \
  'CREATE SCHEMA e2e_more' 'CREATE TABLE e2e_more.added (id serial PRIMARY KEY, note text)' \
  'CREATE TABLE e2e_log (id serial PRIMARY KEY, note text)' 'REVOKE UPDATE, DELETE ON e2e_log FROM app_api'
added=$written
docker build -q --label e2e.tag=t2 -f apps/api/Dockerfile -t "localhost:$registry_port/app-api:t2" . > /dev/null
docker push -q "localhost:$registry_port/app-api:t2" > /dev/null

say "deploy t2"
deploy t2
[ "$(running_tag)" = t2 ] || fail "the running api image is not t2"
[ "$(items)" = "$before" ] || fail "records changed after deploying t2"
[ "$(ssh_vps "cat $DEPLOY_PATH/.deploy/previous")" = t1 ] || fail "previous is not t1"
migration=$(applied_migration)

same_file "deploy t2"

say "tables of a new migration work at once, and a REVOKE of a migration stays"
for table in e2e_added e2e_more.added e2e_log; do
  api_sql "INSERT INTO $table (note) VALUES (\$\$x\$\$)" > /dev/null || fail "app_api cannot insert into $table"
  [ "$(api_sql "SELECT count(*) FROM $table")" = 1 ] || fail "app_api cannot read $table"
done
api_sql "UPDATE e2e_added SET note = \$\$y\$\$" > /dev/null || fail "app_api cannot update"
refused "DELETE FROM e2e_log"

say "rollback to t1"
ssh_vps "cd $DEPLOY_PATH && bash scripts/rollback.sh"
[ "$(ssh_vps "cat $DEPLOY_PATH/.deploy/current")" = t1 ] || fail "current is not t1 after rollback"
[ "$(running_tag)" = t1 ] || fail "the running api image is not t1 after rollback"
curl --fail --silent "$base/api/health" | jq -e '.status == "ok"' > /dev/null
[ "$(items)" = "$before" ] || fail "records changed after rollback"
api_uses_own_account
refused "DELETE FROM e2e_log"

same_file "the rollback"

say "backups exist, are readable, and only BACKUP_KEEP are kept"
count=$(ssh_vps "ls $DEPLOY_PATH/backups/*.dump | wc -l")
[ "$count" = 2 ] || fail "expected 2 backups (3 deploys, BACKUP_KEEP=2), found $count"
ssh_vps "cd $DEPLOY_PATH && docker compose -f docker-compose.prod.yml exec -T db pg_restore --list < \$(ls -1t backups/*.dump | head -n 1) > /dev/null"
[ "$(ssh_vps "md5sum < '$DEPLOY_PATH/.env'")" = "$env_sum" ] || fail ".env was changed by a deploy"

say "a migration that fails stops the deploy and leaves the old release running"
# t3 is t2 plus a migration that creates a table and then fails.
write_migration e2e_broken 9999 "$migration" 'CREATE TABLE e2e_half_applied (id int)' 'SELECT * FROM e2e_no_such_table'
broken=$written
docker build -q --label e2e.tag=t3 -f apps/api/Dockerfile -t "localhost:$registry_port/app-api:t3" . > /dev/null
remove_migration "$broken"
docker tag "localhost:$registry_port/app-web:t2" "localhost:$registry_port/app-web:t3"
docker push -q "localhost:$registry_port/app-api:t3" > /dev/null
docker push -q "localhost:$registry_port/app-web:t3" > /dev/null

# DR-09: the password is changed in .env for this deploy too.
old_password=$api_password; api_password=e2e-api-second
ssh_vps "sed -i s/^API_DB_PASSWORD=.*/API_DB_PASSWORD=$api_password/ '$DEPLOY_PATH/.env'"

dump_before=$(newest_dump)
sleep 1 # dumps are named by the second
if deploy t3 > "$work/broken.log" 2>&1; then cat "$work/broken.log"; fail "deploy succeeded with a broken migration"; fi
grep -q "e2e_no_such_table" "$work/broken.log" || { cat "$work/broken.log"; fail "the broken migration was not what stopped the deploy"; }
grep -q "DURING the database migration" "$work/broken.log" || fail "the failure does not say the migration was what failed"
[ "$(newest_dump)" != "$dump_before" ] || fail "no backup was taken before the failing migration"
[ "$(running_tag)" = t1 ] || fail "the old release is no longer running"
[ "$(ssh_vps "cat $DEPLOY_PATH/.deploy/current")" = t1 ] || fail "current moved to the failed release"
curl --fail --silent "$base/api/health" | jq -e '.status == "ok"' > /dev/null
[ "$(items)" = "$before" ] || fail "records changed after a failed migration"
[ "$(applied_migration)" = "$migration" ] || fail "the failed migration was recorded as applied"
# The running release still has the old password, and can open new connections with it.
ssh_vps "cd $DEPLOY_PATH && docker compose -f docker-compose.prod.yml restart api" > /dev/null 2>&1
signed --retry 20 --retry-all-errors --retry-delay 1 "$base/api/items" > /dev/null || fail "the old release cannot reach the database after a failed password change"

say "a rollback after the failed deploy is harmless"
ssh_vps "cd $DEPLOY_PATH && bash scripts/rollback.sh"
[ "$(ssh_vps "cat $DEPLOY_PATH/.deploy/previous")" = t1 ] || fail "previous is not t1 after the second rollback"
[ "$(running_tag)" = t1 ] || fail "the running api image is not t1 after the second rollback"
[ "$(items)" = "$before" ] || fail "records changed after the second rollback"

# Alembic, Flyway and goose run in one transaction, so nothing is left behind. Prisma records the failure and refuses
# every later deploy until it is resolved with the command given in the runbook.
if [ "$transactional" = true ]; then
  # A count, so a failing ssh or psql (empty output) cannot pass.
  [ "$(sql "SELECT count(*) FROM information_schema.tables WHERE table_name = \$\$e2e_half_applied\$\$")" = 0 ] || fail "the failed migration left a table behind"
else
  say "Prisma: the next deploy is refused until the failed migration is resolved"
  if deploy t2 > "$work/blocked.log" 2>&1; then fail "deploy succeeded with an unresolved migration"; fi
  grep -q "P3009" "$work/blocked.log" || { cat "$work/blocked.log"; fail "the unresolved migration was not what stopped the deploy"; }
  # The command is taken from the generated runbook, so the document cannot drift from what works.
  # shellcheck disable=SC2016 # the backticks are the markdown around the command, not a substitution
  resolve=$(grep -o '`(set -a;[^`]*`' docs/runbook-deploy.md | tr -d '`' | sed 's/<[^>]*>/99999999999999_e2e_broken/')
  [ -n "$resolve" ] || fail "the runbook has no resolve command"
  ssh_vps "cd $DEPLOY_PATH && $resolve"
fi

say "the next good release deploys"
deploy t2
[ "$(running_tag)" = t2 ] || fail "the running api image is not t2 after the repair"
[ "$(items)" = "$before" ] || fail "records changed after deploying again"
api_uses_own_account
[ "$(api_sql "SELECT 1")" = 1 ] || fail "the new password does not work"
api_password=$old_password
if api_sql "SELECT 1" > /dev/null; then fail "the old password still works"; fi
api_password=e2e-api-second
remove_migration "$added"

say "restoring over the running database keeps a REVOKE of a migration"
dump=$(newest_dump)
ssh_vps "cd $DEPLOY_PATH && bash scripts/db-role.sh restore '$dump'" || fail "the restore failed"
[ "$(items)" = "$before" ] || fail "records differ after the restore"
refused "DELETE FROM e2e_log"
refused "UPDATE e2e_log SET note = note"
api_sql "INSERT INTO e2e_log (note) VALUES (\$\$z\$\$)" > /dev/null || fail "app_api lost a right in the restore"

say "the daily backup leaves the server encrypted and can be restored from that copy"
# The key pair belongs to the operator; it is on this server only because the test has no other machine with age.
ssh_vps "age-keygen -o /home/deploy/operator.key 2> /dev/null"
recipient=$(ssh_vps "age-keygen -y /home/deploy/operator.key")
ssh_vps "printf 'BACKUP_REMOTE=rclone:/home/deploy/offsite\nBACKUP_AGE_RECIPIENT=%s\nBACKUP_KEEP_DAILY=2\n' '$recipient' >> '$DEPLOY_PATH/.env'"
dumps_before=$(ssh_vps "ls $DEPLOY_PATH/backups")
ssh_vps "cd $DEPLOY_PATH && bash scripts/backup.sh daily" > "$work/daily.log" 2>&1 || { cat "$work/daily.log"; fail "the daily backup failed"; }
daily=$(ssh_vps "cd $DEPLOY_PATH && ls -1t backups/*.daily.dump | head -n 1")
copy=/home/deploy/offsite/${daily#backups/}.age
[ "$(ssh_vps "cd /home/deploy/offsite && ls *.age")" = "${copy##*/}" ] || fail "the copy off the server is not exactly the encrypted dump"
ssh_vps "head -n 1 '$copy' | grep -q '^age-encryption.org'" || fail "the copy is not encrypted by age"
ssh_vps "age -d -i /home/deploy/operator.key -o /home/deploy/decrypted.dump '$copy' && cmp /home/deploy/decrypted.dump $DEPLOY_PATH/$daily" \
  || fail "the decrypted copy differs from the dump"
[ "$(ssh_vps "cat $DEPLOY_PATH/backups/*.age 2> /dev/null | wc -c")" = 0 ] || fail "an encrypted file was left in backups/"
[ -z "$(ssh_vps "find $DEPLOY_PATH/backups -name '*.dump' ! -perm 600")" ] || fail "a dump is readable by others"
[ "$(ssh_vps "stat -c %a $DEPLOY_PATH/backups")" = 700 ] || fail "backups/ is open to others"
[ -z "$(comm -23 <(echo "$dumps_before" | sort) <(ssh_vps "ls $DEPLOY_PATH/backups" | sort))" ] || fail "the daily backup removed a deploy dump"
signed -X POST "${json[@]}" -d '{"title":"after-the-daily"}' "$base/api/items" > /dev/null
ssh_vps "cd $DEPLOY_PATH && bash scripts/db-role.sh restore /home/deploy/decrypted.dump" > "$work/restore.log" 2>&1 \
  || { cat "$work/restore.log"; fail "the decrypted copy cannot be restored"; }
[ "$(items)" = "$before" ] || fail "records differ after restoring the decrypted copy"

say "a key that age does not accept stops the backup before anything leaves the server"
ssh_vps "echo BACKUP_AGE_RECIPIENT=age1notakey >> '$DEPLOY_PATH/.env'"
if ssh_vps "cd $DEPLOY_PATH && bash scripts/backup.sh daily" > "$work/badkey.log" 2>&1; then fail "a backup ran with a bad key"; fi
grep -q "not a public key" "$work/badkey.log" || { cat "$work/badkey.log"; fail "the bad key was not what stopped the backup"; }
[ "$(ssh_vps "ls /home/deploy/offsite/*.age | wc -l")" = 1 ] || fail "something was copied with a bad key"
ssh_vps "echo BACKUP_AGE_RECIPIENT=$recipient >> '$DEPLOY_PATH/.env'"

say "cron runs the daily backup"
docker exec cc-e2e-vps crond
# shellcheck disable=SC2016 # expanded on the server
at=$(ssh_vps 'date -d @$(($(date +%s) + 70)) +%H:%M')
ssh_vps "cd $DEPLOY_PATH && rm .deploy/last-daily && bash scripts/backup-cron.sh install $at && bash scripts/backup-cron.sh install $at"
[ "$(ssh_vps "crontab -l | grep -c 'scripts/backup.sh'")" = 1 ] || fail "installing twice does not leave one job"
for _ in $(seq 1 30); do ssh_vps "test -f '$DEPLOY_PATH/.deploy/last-daily'" && break; sleep 5; done
ssh_vps "test -f '$DEPLOY_PATH/.deploy/last-daily'" \
  || { ssh_vps "cat $DEPLOY_PATH/.deploy/backup.log" || true; fail "cron did not run the daily backup"; }
[ "$(ssh_vps "ls /home/deploy/offsite/*.age | wc -l")" = 2 ] || fail "the run of cron did not copy the dump"
ssh_vps "cd $DEPLOY_PATH && bash scripts/backup-cron.sh status" | grep -q '0 hours ago' || fail "status does not show the last run"
ssh_vps "cd $DEPLOY_PATH && bash scripts/backup-cron.sh remove"
[ "$(ssh_vps "crontab -l | grep -c 'scripts/backup.sh'" || true)" = 0 ] || fail "remove left the job"

say "the same copy goes out with rsync"
ssh_vps "echo BACKUP_REMOTE=/home/deploy/offsite-rsync/ >> '$DEPLOY_PATH/.env'"
ssh_vps "cd $DEPLOY_PATH && bash scripts/backup.sh" > /dev/null || fail "the backup with rsync failed"
[ "$(ssh_vps "ls /home/deploy/offsite-rsync/*.dump.age | wc -l")" = 1 ] || fail "rsync did not copy the encrypted dump"

# ST-10
if [ "$storage" = true ]; then
  say "uploaded files are copied off the server once each, and come back on a new volume"
  ssh_vps "printf 'BACKUP_REMOTE=rclone:/home/deploy/offsite-files\nBACKUP_AGE_RECIPIENT=%s\n' '$recipient' >> '$DEPLOY_PATH/.env'"
  ssh_vps "cd $DEPLOY_PATH && bash scripts/backup.sh daily" > "$work/files.log" 2>&1 || { cat "$work/files.log"; fail "the backup of the files failed"; }
  grep -q 'files: 1 copied, 0 failed' "$work/files.log" || { cat "$work/files.log"; fail "the file was not copied"; }
  ssh_vps "head -n 1 /home/deploy/offsite-files/files/*.age | grep -q '^age-encryption.org'" || fail "the copy of the file is not encrypted"
  ssh_vps "cd $DEPLOY_PATH && bash scripts/backup.sh daily" 2>&1 | grep -q 'files: 0 copied, 0 failed' || fail "a second backup copied the file again"
  # The volume of this throwaway server only: it is what a lost disk looks like.
  ssh_vps "cd $DEPLOY_PATH && docker compose -f docker-compose.prod.yml rm -sf api > /dev/null && docker volume rm \$(docker volume ls -q | grep '_files-data\$') > /dev/null && . .deploy/env && export IMAGE_PREFIX IMAGE_TAG && docker compose -f docker-compose.prod.yml up -d --wait api > /dev/null" \
    || fail "cannot start the api on a new volume"
  ssh_vps "cd /home/deploy/offsite-files/files && mkdir /home/deploy/decrypted-files && for f in *.age; do age -d -i /home/deploy/operator.key -o /home/deploy/decrypted-files/\${f%.age} \$f; done"
  ssh_vps "cd $DEPLOY_PATH && bash scripts/restore-files.sh /home/deploy/decrypted-files" || fail "the files cannot be restored"
  same_file "the restore"
  # The API may remove what restore-files.sh put there.
  signed -X DELETE "$base/api/files/$(jq .id "$work/uploaded.json")" || fail "a restored file cannot be deleted"
  ssh_vps "sed -i '/^BACKUP_REMOTE=rclone:\/home\/deploy\/offsite-files\$/d' '$DEPLOY_PATH/.env'; echo BACKUP_REMOTE=/home/deploy/offsite-rsync/ >> '$DEPLOY_PATH/.env'"
fi

# Two more servers, each in its own directory and so with its own containers and database. The one before is only
# stopped, to free port 80.
stop_stack() { ssh_vps "cd $DEPLOY_PATH && docker compose -f docker-compose.prod.yml stop" > /dev/null 2>&1; }
upload() { ssh_vps "mkdir -p '$DEPLOY_PATH'"; tar -c docker-compose.prod.yml Caddyfile .env.prod.example scripts | ssh_vps "tar -x -C '$DEPLOY_PATH'"; }
# The log of the database never holds a password of this run.
no_password_logged() {
  local log
  log=$(ssh_vps "cd $DEPLOY_PATH && docker compose -f docker-compose.prod.yml logs --no-log-prefix db" 2>&1)
  grep -q 'database system is ready' <<< "$log" || fail "could not read the database log"
  ! grep -qE 'e2e-api-(first|second)|e2e-secret' <<< "$log" || fail "a password is in the database log"
}
no_password_logged

say "a server set up before app_api moves over without losing data"
stop_stack
dumped_items=$before
export DEPLOY_PATH=/home/deploy/older
# The files as they were: one account for everything, and no password for another.
mkdir "$work/older"
cp -r docker-compose.prod.yml Caddyfile .env.prod.example scripts "$work/older/"
# shellcheck disable=SC2016 # the ${...} are compose's own, matched as text
sed -i 's|app_api:${API_DB_PASSWORD:-unset}|app:${POSTGRES_PASSWORD}|' "$work/older/docker-compose.prod.yml"
sed -i '/db-role\.sh/d; /require_api_db_password/d' "$work/older/scripts/deploy.sh"
upload
ssh_vps "printf 'POSTGRES_PASSWORD=e2e-secret\nDOMAIN=\nBACKUP_KEEP=2\nDEPLOY_ENV=dev\n$jwt_line\n' > '$DEPLOY_PATH/.env'"
(cd "$work/older" && bash "$project_dir/scripts/ci-deploy.sh" dev t1)
signed -X POST "${json[@]}" -d '{"title":"from-before"}' "$base/api/items" > /dev/null
[ "$(sql "SELECT count(*) FROM pg_roles WHERE rolname = \$\$app_api\$\$")" = 0 ] || fail "the older files made app_api"
if deploy t1 > "$work/move.log" 2>&1; then fail "the move started without API_DB_PASSWORD"; fi
grep -q "API_DB_PASSWORD is not set" "$work/move.log" || { cat "$work/move.log"; fail "the move stopped for another reason"; }
[ "$(items)" = 1 ] || fail "the refused deploy broke the running release"
# The new backup.sh runs before the variable is added (it is what cron calls).
ssh_vps "cd $DEPLOY_PATH && bash scripts/backup.sh" > /dev/null || fail "backup.sh fails without API_DB_PASSWORD"
ssh_vps "cp \$(ls -1t $DEPLOY_PATH/backups/*.dump | head -n 1) /home/deploy/before-app-api.dump"
ssh_vps "echo API_DB_PASSWORD=$api_password >> '$DEPLOY_PATH/.env'"
deploy t1
[ "$(items)" = 1 ] || fail "records were lost in the move"
signed -X POST "${json[@]}" -d '{"title":"after"}' "$base/api/items" > /dev/null
[ "$(items)" = 2 ] || fail "the API cannot write after the move"
api_uses_own_account
no_password_logged

say "a new server: a failing role step logs no password, then the dump is restored into it"
stop_stack
export DEPLOY_PATH=/home/deploy/restored
upload
ssh_vps "printf 'POSTGRES_PASSWORD=e2e-secret\nAPI_DB_PASSWORD=$api_password\nDOMAIN=\nBACKUP_KEEP=2\nDEPLOY_ENV=dev\n$jwt_line\n' > '$DEPLOY_PATH/.env'"
ssh_vps "cd $DEPLOY_PATH && docker compose -f docker-compose.prod.yml up -d --wait db" > /dev/null 2>&1
# The account does not exist yet, so the statement that carries the password fails.
if ssh_vps "cd $DEPLOY_PATH && bash scripts/db-role.sh enable" > "$work/enable.log" 2>&1; then fail "enable succeeded without the account"; fi
grep -q 'app_api' "$work/enable.log" || { cat "$work/enable.log"; fail "enable failed for another reason"; }
! grep -q "$api_password" "$work/enable.log" || fail "enable printed the password"
no_password_logged
ssh_vps "cd $DEPLOY_PATH && bash scripts/db-role.sh prepare && bash scripts/db-role.sh prepare" || fail "prepare is not repeatable"
ssh_vps "cd $DEPLOY_PATH && bash scripts/db-role.sh restore '$dump'" \
  || fail "the dump cannot be restored into a new database"
deploy t2
[ "$(items)" = "$dumped_items" ] || fail "the API does not read the restored records"
api_uses_own_account
refused "DELETE FROM e2e_log"

say "a dump taken before app_api is readable after the restore"
ssh_vps "cd $DEPLOY_PATH && bash scripts/db-role.sh restore /home/deploy/before-app-api.dump" || fail "the older dump cannot be restored"
[ "$(items)" = 1 ] || fail "the API does not read the records of the older dump"
# e2e_log is newer than that dump, survives the restore, and keeps what its migration revoked.
refused "DELETE FROM e2e_log"

say "A5b passed"
