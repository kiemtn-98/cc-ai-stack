#!/usr/bin/env bash
# Keeps app_api, the database account of the API: it reads and writes rows and nothing else. Migrations, backups and
# restores keep using "app", the owner of the tables. Safe to run again; needs the db service running.
# Usage: bash scripts/db-role.sh prepare | enable | restore <dump>
#   prepare  creates app_api, without a login, and grants it the data; before the migrations.
#   enable   lets it log in with API_DB_PASSWORD of .env; after the migrations.
#   restore  replaces the data with a dump of backups/. Use it instead of pg_restore: a plain pg_restore would give
#            app_api back the rights a migration has revoked.
set -euo pipefail
# shellcheck source=lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

# SQL comes on stdin, so no password is ever on a command line.
sql() { compose exec -T db psql -q -X -v ON_ERROR_STOP=1 -v VERBOSITY=terse -U app -d app; }

# Everything that exists. Only for a new account and for a dump without rights: it would undo a REVOKE of a migration.
grant_existing="
    FOR s IN SELECT nspname FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname <> 'information_schema' LOOP
      EXECUTE format('GRANT USAGE ON SCHEMA %I TO app_api', s);
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO app_api', s);
      EXECUTE format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA %I TO app_api', s);
    END LOOP;"

prepare() {
  # What "app" creates later is covered by the default privileges.
  sql <<SQL
BEGIN;
DO \$\$
DECLARE s text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_api') THEN
    CREATE ROLE app_api NOLOGIN;$grant_existing
  END IF;
END \$\$;
ALTER DEFAULT PRIVILEGES FOR ROLE app GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_api;
ALTER DEFAULT PRIVILEGES FOR ROLE app GRANT USAGE, SELECT ON SEQUENCES TO app_api;
ALTER DEFAULT PRIVILEGES FOR ROLE app GRANT USAGE ON SCHEMAS TO app_api;
COMMIT;
SQL
}

case ${1:-} in
  prepare) prepare ;;
  enable)
    require_api_db_password
    # The first three lines keep the password out of the database log, also when the statement fails.
    sql <<SQL
SET log_statement = none;
SET log_min_duration_statement = -1;
SET log_min_error_statement = panic;
ALTER ROLE app_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '$(api_db_password)';
SQL
    ;;
  restore)
    file=${2:-}
    # The path is relative to the deploy directory, where lib.sh has moved to.
    [ -f "$file" ] || die "no dump '$file'; usage: db-role.sh restore backups/<file>.dump"
    exec 9> .deploy/lock
    flock -n 9 || die "a deploy is running"
    # Does the dump say what app_api may do? One taken before the account existed does not.
    grants=$(compose exec -T db pg_restore -f - < "$file" | { grep -c '^GRANT .* TO app_api;' || true; })
    # The account has to exist for the GRANT statements of the dump.
    prepare
    # A restored table must get the rights of the dump only, not the default ones on top.
    trap prepare EXIT
    sql <<'SQL'
ALTER DEFAULT PRIVILEGES FOR ROLE app REVOKE ALL ON TABLES FROM app_api;
ALTER DEFAULT PRIVILEGES FOR ROLE app REVOKE ALL ON SEQUENCES FROM app_api;
ALTER DEFAULT PRIVILEGES FOR ROLE app REVOKE ALL ON SCHEMAS FROM app_api;
SQL
    compose exec -T db pg_restore -U app -d app --clean --if-exists --single-transaction < "$file"
    if [ "$grants" = 0 ]; then
      sql <<SQL
DO \$\$
DECLARE s text;
BEGIN$grant_existing
END \$\$;
SQL
    fi
    echo "restored: $file"
    ;;
  *) die "usage: db-role.sh prepare | enable | restore <dump>" ;;
esac
