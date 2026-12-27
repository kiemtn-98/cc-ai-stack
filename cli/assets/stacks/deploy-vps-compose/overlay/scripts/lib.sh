# shellcheck shell=bash
# Shared by the deploy scripts; sourced, not run. Works in the deploy directory on the server.
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 1
mkdir -p .deploy backups

die() { echo "error: $*" >&2; exit 1; }

[ -f .env ] || die "missing .env in $PWD; copy .env.prod.example and fill it in"

# Reads KEY from .env without sourcing it (values may contain shell characters).
env_get() { sed -n "s/^$1=//p" .env | tail -n 1; }
# The same for a value that holds no spaces and no quotes of its own.
env_value() { env_get "$1" | tr -d "\"' \t\r"; }

# Whole hours since the last "backup.sh daily" that worked; nothing when there never was one.
daily_backup_age() {
  local last
  last=$(cat .deploy/last-daily 2> /dev/null || true)
  [[ $last =~ ^[0-9]+$ ]] || return 0
  echo "$(( ($(date +%s) - last) / 3600 ))"
}

# Says so when the daily backup stopped, or was never turned on on a server that matters. Never fails a deploy.
warn_daily_backup() {
  local hours
  hours=$(daily_backup_age)
  if [ -n "$hours" ]; then
    [ "$hours" -le 26 ] || echo "warning: the last daily backup finished $hours hours ago; see bash scripts/backup-cron.sh status" >&2
  elif [ "$1" != dev ]; then
    echo "warning: no daily backup has ever finished on this server; turn it on with bash scripts/backup-cron.sh install" >&2
  fi
}

# The password of app_api, the database account of the API. It is put into a URL and an SQL string, hence the narrow
# alphabet. The message never shows a value.
api_db_password() { env_get API_DB_PASSWORD | tr -d '\r'; }

require_api_db_password() {
  local LC_ALL=C value owner hint
  value=$(api_db_password)
  owner=$(env_get POSTGRES_PASSWORD | tr -d "\"'\r")
  hint="(make one with: openssl rand -hex 24); nothing was changed"
  [ -n "$value" ] || die "API_DB_PASSWORD is not set in $PWD/.env; add the line API_DB_PASSWORD=<password> $hint"
  [[ $value =~ ^[A-Za-z0-9._~-]+$ ]] || die "API_DB_PASSWORD in .env may only contain letters, digits and . _ ~ - $hint"
  [ "$value" != "$owner" ] || die "API_DB_PASSWORD in .env must differ from POSTGRES_PASSWORD $hint"
}__DEPLOY_AUTH_LIB__

# Image prefix and tag of the running release; the caller may override them in the environment.
if [ -f .deploy/env ]; then
  [ -n "${IMAGE_PREFIX:-}" ] || IMAGE_PREFIX=$(sed -n 's/^IMAGE_PREFIX=//p' .deploy/env | tail -n 1)
  [ -n "${IMAGE_TAG:-}" ] || IMAGE_TAG=$(sed -n 's/^IMAGE_TAG=//p' .deploy/env | tail -n 1)
fi
export IMAGE_PREFIX="${IMAGE_PREFIX:-}" IMAGE_TAG="${IMAGE_TAG:-}"

compose() { docker compose -f docker-compose.prod.yml "$@"; }

# Checks the API through the reverse proxy, the way a visitor reaches it.
health_check() {
  local domain url
  local args=(--fail --silent --show-error --retry 30 --retry-all-errors --retry-delay 2)
  domain=$(env_get DOMAIN)
  if [ -n "$domain" ]; then
    # -k: the certificate may still be on its way on the first deploy.
    url="https://$domain/api/health"
    args+=(-k --resolve "$domain:443:127.0.0.1")
  else
    url="http://127.0.0.1/api/health"
  fi
  curl "${args[@]}" "$url" > /dev/null
}
