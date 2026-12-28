#!/usr/bin/env bash
# Copies the uploaded files that BACKUP_REMOTE does not have yet, each one once: a file never changes.
# Nothing is ever removed there. "backup.sh daily" runs this; it needs the db service and the api container.
# Usage: bash scripts/backup-files.sh
set -euo pipefail
# The files are what users trusted the server with: only the deploy user may read the copies on their way out.
umask 077
# shellcheck source=lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
# cron starts with a very short PATH.
PATH="$PATH:/usr/local/bin:/snap/bin"

remote=$(env_get BACKUP_REMOTE | tr -d '\r')
[[ $remote != \"*\" && $remote != \'*\' ]] || remote=${remote:1:${#remote}-2}
recipient=$(env_value BACKUP_AGE_RECIPIENT)
if [ -z "$remote" ]; then
  # A second copy on the same disk would protect from little and could fill it.
  echo "warning: BACKUP_REMOTE is not set: the uploaded files are NOT backed up (see \"Uploaded files\" in docs/runbook-deploy.md)" >&2
  exit 0
fi
if [ -n "$recipient" ]; then
  [[ $recipient != AGE-SECRET-KEY-* ]] || die "BACKUP_AGE_RECIPIENT holds a secret key; nothing was copied"
  command -v age > /dev/null || die "BACKUP_AGE_RECIPIENT is set but age is not installed; nothing was copied"
  age -r "$recipient" < /dev/null > /dev/null 2>&1 || die "BACKUP_AGE_RECIPIENT is not a public key that age accepts; nothing was copied"
else
  echo "warning: BACKUP_AGE_RECIPIENT is not set: the copies at BACKUP_REMOTE are NOT encrypted" >&2
fi
if [[ $remote == rclone:* ]]; then
  [[ ${remote#rclone:} == /* || ${remote#rclone:} == ?*:* ]] || die "BACKUP_REMOTE must be rclone:<remote>:<path>; nothing was copied"
fi

exec 8> .deploy/files-lock
flock -n 8 || die "another copy of the uploaded files is running"

sql() { compose exec -T db psql -U app -d app -v ON_ERROR_STOP=1 -tAc "$1" < /dev/null; }

# What was copied, and where to: another target or key copies everything again.
list=.deploy/files-copied
header="$remote $recipient"
[ "$(head -n 1 "$list" 2> /dev/null || true)" = "$header" ] || printf '%s\n' "$header" > "$list"

stage=$(mktemp -d .deploy/files.XXXXXX)
trap 'rm -rf -- "$stage"' EXIT
mkdir "$stage/files"

# The rows are the list: whatever has one has its content on the volume.
keys=$(sql 'select key from files') || die "cannot read the list of files from the database"
copied=0
failed=0
while read -r key; do
  [[ $key =~ ^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$ ]] || continue
  ! grep -qxF -- "$key" "$list" || continue
  file="$stage/files/$key"
  if ! reason=$(compose cp "api:/data/files/$key" "$file" < /dev/null 2>&1); then
    # Deleted since the list was made: there is nothing to copy. On its own line, so a database that does not
    # answer stops the run instead of looking like that.
    row=$(sql "select 1 from files where key = '$key'") || die "cannot ask the database about the file $key"
    [ -n "$row" ] || continue
    echo "error: cannot read the file $key: $reason" >&2
    failed=$((failed + 1))
    continue
  fi
  upload=$file
  sent=true
  if [ -n "$recipient" ]; then
    upload="$file.age"
    age -r "$recipient" -o "$upload" "$file" && rm -f -- "$file" || sent=false
  fi
  if [ "$sent" = true ]; then
    case $remote in
      rclone:*)
        target=${remote#rclone:}
        [[ $target == *: ]] || target="${target%/}/"
        rclone copyto -- "$upload" "${target}files/$(basename "$upload")" < /dev/null || sent=false
        ;;
      # The folder holds this one file, so this puts it into files/ at the target and creates that folder.
      *) rsync -a -- "$stage/files" "$remote" < /dev/null || sent=false ;;
    esac
  fi
  rm -f -- "$stage/files/"*
  if [ "$sent" = true ]; then
    printf '%s\n' "$key" >> "$list"
    copied=$((copied + 1))
  else
    echo "error: could not copy the file $key" >&2
    failed=$((failed + 1))
  fi
done <<< "$keys"

echo "files: $copied copied, $failed failed"
[ "$failed" = 0 ]
