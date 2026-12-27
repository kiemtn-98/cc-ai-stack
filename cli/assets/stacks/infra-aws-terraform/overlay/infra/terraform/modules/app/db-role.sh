# Keeps app_api, the database account of the API: it reads and writes rows and nothing else. The migrations keep using
# the owner of the tables. It runs inside the one-off "db-role" task (ecs.tf), as the database is only reachable from
# the network of the tasks; scripts/aws-deploy.sh starts it. Safe to run again.
#   ACTION=prepare  creates app_api, without a login, and grants it the data; before the migrations.
#   ACTION=enable   sets its password, lets it log in and checks that it can; after the migrations.
# DATABASE_URL is the owner; API_DB_PASSWORD and API_DATABASE_URL are app_api. All three come from Secrets Manager.
set -eu

export PGCONNECT_TIMEOUT=10
owner() { psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1 -v VERBOSITY=terse "$@"; }

prepare() {
  # Grants what exists only when the account is new: a later run would undo a REVOKE of a migration. Only what the
  # owner owns, as extensions of RDS keep objects of another account in the same schemas.
  # What the owner creates later is covered by the default privileges.
  owner <<'SQL'
BEGIN;
DO $$
DECLARE r record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_api') THEN
    CREATE ROLE app_api NOLOGIN;
    FOR r IN SELECT nspname FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname <> 'information_schema'
        AND pg_has_role(nspowner, 'USAGE') LOOP
      EXECUTE format('GRANT USAGE ON SCHEMA %I TO app_api', r.nspname);
    END LOOP;
    FOR r IN SELECT c.oid::regclass AS name, c.relkind AS kind FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema' AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
          AND pg_has_role(c.relowner, 'USAGE') LOOP
      IF r.kind = 'S' THEN
        EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE %s TO app_api', r.name);
      ELSE
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %s TO app_api', r.name);
      END IF;
    END LOOP;
  END IF;
END $$;
ALTER DEFAULT PRIVILEGES GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_api;
ALTER DEFAULT PRIVILEGES GRANT USAGE, SELECT ON SEQUENCES TO app_api;
ALTER DEFAULT PRIVILEGES GRANT USAGE ON SCHEMAS TO app_api;
COMMIT;
SQL
}

enable_login() {
  # The master user of RDS may not change the logging settings, so the password must never be part of a statement:
  # \password reads it from stdin and sends only its SCRAM hash. printf is built into the shell, no process shows it.
  printf '%s\n%s\n' "$API_DB_PASSWORD" "$API_DB_PASSWORD" | owner -c '\password app_api' -c 'ALTER ROLE app_api LOGIN'
  # Signs in the way the api will, and refuses an account that could do more than read and write rows.
  result=$(psql "$API_DATABASE_URL" -X -q -v ON_ERROR_STOP=1 -tAc "
    SELECT current_user || ':' || (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls
      OR EXISTS (SELECT 1 FROM pg_roles o WHERE o.rolname IN ('app', 'rds_superuser') AND pg_has_role(current_user, o.oid, 'MEMBER')))
    FROM pg_roles WHERE rolname = current_user")
  [ "$result" = app_api:false ] || { echo "error: the account of the api is not a plain app_api (got $result)" >&2; exit 1; }
}

# The two secrets are written apart. After a move to another instance, one could still name the old database, and the
# api would write there while the migrations change the new one.
[ "${DATABASE_URL#*@}" = "${API_DATABASE_URL#*@}" ] || {
  echo "error: the api and the migrations point at different databases; see \"Backup and restore\" in docs/runbook-deploy.md" >&2
  exit 1
}

case ${ACTION:-} in
  prepare) prepare ;;
  enable) enable_login ;;
  *) echo "error: ACTION must be prepare or enable" >&2; exit 1 ;;
esac
echo "db-role $ACTION: done"
