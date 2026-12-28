#!/usr/bin/env bash
# Dumps the database to backups/<timestamp>.dump, checks that the dump can be read and copies it off the server.
# Usage: bash scripts/backup.sh [daily]   (needs the db service running)
# "daily" is what cron runs (scripts/backup-cron.sh): its dumps are named <timestamp>.daily.dump and counted apart.
set -euo pipefail
# A dump holds every row of the database: only the deploy user may read it.
umask 077
# shellcheck source=lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

kind=${1:-}
[ -z "$kind" ] || [ "$kind" = daily ] || die "usage: backup.sh [daily]"
# cron starts with a very short PATH.
PATH="$PATH:/usr/local/bin:/snap/bin"

keep=$(env_get BACKUP_KEEP); keep=${keep:-7}
keep_daily=$(env_value BACKUP_KEEP_DAILY); keep_daily=${keep_daily:-14}
remote=$(env_get BACKUP_REMOTE | tr -d '\r')
# Quotes around the whole value are not part of it; spaces inside a path are.
[[ $remote != \"*\" && $remote != \'*\' ]] || remote=${remote:1:${#remote}-2}
recipient=$(env_value BACKUP_AGE_RECIPIENT)
ping_url=$(env_value BACKUP_PING_URL)

# A wrong setting is refused before the dump, so that it never ends in an unencrypted copy or one that stays here.
[[ $keep_daily =~ ^[1-9][0-9]*$ ]] || die "BACKUP_KEEP_DAILY in .env must be a number from 1 on; nothing was backed up"
if [ -n "$recipient" ]; then
  # The value is not shown: it may be a secret put in the wrong place.
  [[ $recipient != AGE-SECRET-KEY-* ]] \
    || die "BACKUP_AGE_RECIPIENT holds a secret key; put the public key (age1...) there and keep the secret key off this server; nothing was backed up"
  command -v age > /dev/null || die "BACKUP_AGE_RECIPIENT is set but age is not installed; nothing was backed up"
  age -r "$recipient" < /dev/null > /dev/null 2>&1 \
    || die "BACKUP_AGE_RECIPIENT is not a public key that age accepts; nothing was backed up"
fi
# Without "name:" rclone takes the target for a directory, here on the server.
if [[ $remote == rclone:* ]]; then
  [[ ${remote#rclone:} == /* || ${remote#rclone:} == ?*:* ]] \
    || die "BACKUP_REMOTE must be rclone:<remote>:<path> (with the colon after the name of the remote); nothing was backed up"
fi

if [ "$kind" = daily ]; then
  echo "daily backup: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  # Not in the middle of a migration. BusyBox flock cannot wait by itself.
  exec 9> .deploy/lock
  give_up=$((SECONDS + ${BACKUP_LOCK_WAIT:-1800}))
  until flock -n 9; do
    [ "$SECONDS" -lt "$give_up" ] || die "a deploy or another backup still holds .deploy/lock; no daily backup was made"
    sleep 1
  done
fi

# Dumps of an older version of this script were readable by every user of the server.
chmod 700 backups 2> /dev/null || echo "warning: cannot restrict the rights of backups/ (owned by another user?)" >&2
find backups -maxdepth 1 -type f -name '*.dump' -exec chmod 600 {} + 2> /dev/null \
  || echo "warning: cannot restrict the rights of the dumps in backups/ (owned by another user?)" >&2

suffix=dump
[ "$kind" != daily ] || suffix=daily.dump
file="backups/$(date -u +%Y%m%dT%H%M%SZ).$suffix"
trap 'rm -f -- "$file.tmp" "$file.age"' EXIT

compose exec -T db pg_dump -U app -d app -Fc > "$file.tmp"
if ! compose exec -T db pg_restore --list < "$file.tmp" > /dev/null; then
  die "the dump is not readable; nothing was kept"
fi
mv "$file.tmp" "$file"

# Newest first; delete the rest of the same kind, so that many deploys in a day cannot remove the daily dumps.
# The names are timestamps made above, so parsing ls is safe (and works with BusyBox).
# shellcheck disable=SC2010,SC2012
if [ "$kind" = daily ]; then
  ls -1t backups/*.daily.dump | tail -n +"$((keep_daily + 1))" | xargs -r rm -f --
else
  ls -1t backups/*.dump | grep -v '\.daily\.dump$' | tail -n +"$((keep + 1))" | xargs -r rm -f --
fi

# The dump is taken: a slow or hanging copy must not keep a deploy, a rollback or a restore waiting.
[ "$kind" != daily ] || exec 9>&-

if [ -n "$remote" ]; then
  upload=$file
  if [ -n "$recipient" ]; then
    upload="$file.age"
    age -r "$recipient" -o "$upload" "$file"
  else
    echo "warning: BACKUP_AGE_RECIPIENT is not set: the copy at BACKUP_REMOTE is NOT encrypted (see \"Backups\" in docs/runbook-deploy.md)" >&2
  fi
  case $remote in
    rclone:*)
      target=${remote#rclone:}
      # "name:" is the root of a remote; a slash after the colon would mean something else for some of them.
      [[ $target == *: ]] || target="${target%/}/"
      rclone copyto -- "$upload" "$target$(basename "$upload")"
      ;;
    *) rsync -a -- "$upload" "$remote" ;;
  esac
fi
echo "backup: $file"__STORAGE_BACKUP__

if [ "$kind" = daily ]; then
  # Written only when everything above worked: deploy.sh warns when this gets old.
  date +%s > .deploy/last-daily
  if [ -n "$ping_url" ]; then
    curl --fail --silent --show-error --max-time 30 --retry 3 --output /dev/null "$ping_url" \
      || echo "warning: the backup is done, but calling BACKUP_PING_URL failed" >&2
  fi
fi
