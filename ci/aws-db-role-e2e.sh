#!/usr/bin/env bash
# Runs the db-role script of a generated AWS project against PostgreSQL 17, with an owner account like the master user
# of RDS: not a superuser, allowed to create roles. Needs docker.
# Usage: ci/aws-db-role-e2e.sh <generated-project-dir>
set -euo pipefail
# shellcheck source=retry.sh
. "$(dirname "${BASH_SOURCE[0]}")/retry.sh"

project=$(cd "${1:?usage: aws-db-role-e2e.sh <generated-project-dir>}" && pwd)
script=$project/infra/terraform/modules/app/db-role.sh
[ -f "$script" ] || { echo "FAIL: $script is missing" >&2; exit 1; }
image=public.ecr.aws/docker/library/postgres:17-alpine
name=aws-db-role-e2e-$$
work=$(mktemp -d)
cleanup() { docker rm -fv "$name" > /dev/null 2>&1 || true; docker network rm "$name" > /dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT

say() { printf '\n==> %s\n' "$*"; }
fail() { echo "FAIL: $*" >&2; exit 1; }

pull_image "$image"
docker network create "$name" > /dev/null
docker run -d --name "$name" --network "$name" -e POSTGRES_PASSWORD=root "$image" -c log_statement=all > /dev/null
for _ in $(seq 1 60); do docker exec "$name" pg_isready -q -h "$name" -U postgres && break; sleep 0.5; done
su() { docker exec -i "$name" psql -X -q -v ON_ERROR_STOP=1 -U postgres "$@"; }
su -c "CREATE ROLE app LOGIN CREATEROLE CREATEDB PASSWORD 'owner-pw'"
su -c 'CREATE DATABASE app OWNER app'
# An extension installed by another account, as rdsadmin does on RDS.
su -d app -c 'CREATE EXTENSION pg_stat_statements'

owner_url="postgresql://app:owner-pw@$name:5432/app"
api_url() { echo "postgresql://app_api:$1@$name:5432/app"; }
owner() { docker exec -i "$name" psql -X -q -v ON_ERROR_STOP=1 -tA "$owner_url" "$@"; }
api() { docker exec -i "$name" psql -X -q -v ON_ERROR_STOP=1 -tA "$(api_url "$1")" -c "$2"; }
# role <action> <password> [password in the URL of the api]
role() {
  docker run --rm --network "$name" -e ACTION="$1" -e DATABASE_URL="$owner_url" \
    -e API_DB_PASSWORD="$2" -e API_DATABASE_URL="$(api_url "${3:-$2}")" "$image" sh -c "$(cat "$script")" >> "$work/task.log" 2>&1
}
show() { cat "$work/task.log"; }
pw=FirstPassword0123456789abcdefgh
pw2=SecondPassword0123456789abcdefg

owner -c 'CREATE TABLE items (id serial PRIMARY KEY, note text)' -c "INSERT INTO items (note) VALUES ('old')"

say "[DA-10] [DA-13] prepare and enable on a database with data"
role prepare "$pw" || { show; fail "prepare failed"; }
role enable "$pw" || { show; fail "enable failed"; }
owner -c 'CREATE TABLE added (id serial PRIMARY KEY, note text)' -c 'CREATE SCHEMA other' -c 'CREATE TABLE other.t (id serial PRIMARY KEY)'
[ "$(api "$pw" 'SELECT note FROM items')" = old ] || fail "app_api cannot read the data that was there"
for statement in "INSERT INTO items (note) VALUES ('n')" "INSERT INTO added (note) VALUES ('n')" 'INSERT INTO other.t DEFAULT VALUES' \
  "UPDATE items SET note = 'u'" 'DELETE FROM added' 'SELECT * FROM other.t'; do
  api "$pw" "$statement" > /dev/null || fail "app_api may not run: $statement"
done

say "[DA-11] what app_api may not do"
for statement in 'CREATE TABLE x (i int)' 'DROP TABLE items' 'ALTER TABLE items ADD y int' 'TRUNCATE items' 'CREATE ROLE r' \
  'CREATE SCHEMA z' 'SET ROLE app' 'GRANT app TO app_api' "COPY items TO PROGRAM 'id'"; do
  if api "$pw" "$statement" > /dev/null 2>&1; then fail "app_api may run: $statement"; fi
done

say "[DA-12] running again keeps what a migration revoked"
owner -c 'CREATE TABLE log (id serial PRIMARY KEY)' -c 'REVOKE UPDATE, DELETE ON log FROM app_api'
role prepare "$pw" || { show; fail "the second prepare failed"; }
role enable "$pw" || { show; fail "the second enable failed"; }
if api "$pw" 'DELETE FROM log' > /dev/null 2>&1; then fail "prepare gave back a revoked right"; fi
api "$pw" 'INSERT INTO log DEFAULT VALUES' || fail "app_api lost a right"

say "[DA-15] a new password replaces the old one"
role enable "$pw2" || { show; fail "the rotation failed"; }
api "$pw2" 'SELECT 1' > /dev/null || fail "the new password does not work"
if api "$pw" 'SELECT 1' > /dev/null 2>&1; then fail "the old password still works"; fi

say "[DA-16] the URL of the api does not match its password"
if role enable "$pw2" WrongPassword; then fail "enable succeeded although the api could not sign in"; fi

say "[DA-19] the api and the migrations must not point at different databases"
for action in prepare enable; do
  : > "$work/mismatch.log"
  if docker run --rm --network "$name" -e ACTION="$action" -e DATABASE_URL="$owner_url" -e API_DB_PASSWORD="$pw2" \
    -e API_DATABASE_URL="postgresql://app_api:$pw2@elsewhere:5432/app" "$image" sh -c "$(cat "$script")" > "$work/mismatch.log" 2>&1; then
    fail "$action accepted two different databases"
  fi
  grep -q 'different databases' "$work/mismatch.log" || { cat "$work/mismatch.log"; fail "$action: the mismatch is not what stopped it"; }
  ! grep -q "$pw2\|owner-pw" "$work/mismatch.log" || fail "a password is in the message"
done

say "[DA-16b] an account with a special right is refused"
su -c 'ALTER ROLE app_api CREATEDB'
if role enable "$pw2"; then fail "enable accepted an account that may create databases"; fi
su -c 'ALTER ROLE app_api NOCREATEDB'

say "an unknown action is refused"
if role nothing "$pw2"; then fail "an unknown action was accepted"; fi

say "[DA-14] no password in the log of the database or of the task"
docker logs "$name" > "$work/db.log" 2>&1
grep -q 'SCRAM-SHA-256' "$work/db.log" || fail "the statement log did not record the password change: the check proves nothing"
for secret in "$pw" "$pw2" owner-pw; do
  ! grep -q "$secret" "$work/task.log" || fail "a password is in the log of the task"
done
for secret in "$pw" "$pw2"; do
  ! grep -q "$secret" "$work/db.log" || fail "a password is in the log of the database"
done

say "db-role e2e passed"
