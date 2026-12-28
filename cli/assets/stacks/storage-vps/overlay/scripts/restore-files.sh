#!/usr/bin/env bash
# Puts copies of uploaded files back on the volume. Restore the database first; the api container has to exist.
# Usage: bash scripts/restore-files.sh <directory>     the files as at BACKUP_REMOTE, decrypted (no ".age")
set -euo pipefail
usage="usage: restore-files.sh <directory with the decrypted files>"
[ $# = 1 ] || { echo "error: $usage" >&2; exit 1; }
# Before lib.sh changes the directory.
from=$(cd "$1" 2> /dev/null && pwd) || { echo "error: $1 is not a directory" >&2; exit 1; }
# shellcheck source=lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

# One that is still encrypted was not restored: the folder must not be taken for done and removed.
encrypted=("$from"/*.age)
[ ! -e "${encrypted[0]}" ] || die "$from still holds encrypted files such as ${encrypted[0]##*/}; decrypt them all first; nothing was restored"

count=0
for file in "$from"/*; do
  name=${file##*/}
  [[ -f $file && $name =~ ^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$ ]] || continue
  # The owner it arrives with does not matter: the API only has to read it, and it owns the folder, so it can remove it.
  chmod 644 "$file"
  compose cp "$file" "api:/data/files/$name" > /dev/null
  count=$((count + 1))
done
[ "$count" -gt 0 ] || die "no file to restore in $from (their names are ids, without .age)"
echo "restored $count files"
