#!/usr/bin/env bash
# Runs "backup.sh daily" from the crontab of the user who deploys. deploy.sh never changes the crontab by itself.
# Usage: bash scripts/backup-cron.sh install [HH:MM] | remove | status      (server time, default 02:30)
set -euo pipefail
# shellcheck source=lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

usage="usage: backup-cron.sh install [HH:MM] | remove | status"
action=${1:-}; at=${2:-02:30}
case $action in install | remove | status) ;; *) die "$usage" ;; esac
command -v crontab > /dev/null || die "crontab is not installed on this server (on Debian and Ubuntu: apt install cron)"
# A dump made by another user cannot be removed by the next deploy.
[ -O .deploy ] || die "run this as the user who deploys (the owner of $PWD/.deploy)"

# One block for each deploy directory; lines outside of it are never touched.
begin="# >>> daily backup of $PWD"
end="# <<< daily backup of $PWD"

errors=$(mktemp)
trap 'rm -f -- "$errors"' EXIT
# Only "there is no crontab yet" may count as empty: anything else would end in overwriting the crontab of the user.
if ! table=$(LC_ALL=C crontab -l 2> "$errors"); then
  grep -qiE 'no crontab|no such file' "$errors" || die "cannot read the crontab: $(cat "$errors")"
  table=
fi

has_line() { grep -qxF -- "$1" <<< "$table"; }
if has_line "$begin" && ! has_line "$end"; then
  die "the crontab has the line '$begin' but not '$end'; repair it with crontab -e first"
fi

others() {
  [ -n "$table" ] || return 0
  BEGIN_LINE=$begin END_LINE=$end awk \
    '$0 == ENVIRON["BEGIN_LINE"] { skip = 1; next } skip && $0 == ENVIRON["END_LINE"] { skip = 0; next } !skip' <<< "$table"
}

case $action in
  install)
    [[ $at =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ ]] || die "the time must be HH:MM, for example 02:30"
    # cron reads % as a line end, and the path is quoted with '.
    [[ $PWD != *[%\']* && $PWD != *$'\n'* ]] || die "cron cannot run a path that holds % or ': $PWD"
    job="${at#*:} ${at%:*} * * * bash '$PWD/scripts/backup.sh' daily > '$PWD/.deploy/backup.log' 2>&1"
    { others; printf '%s\n%s\n%s\n' "$begin" "$job" "$end"; } | crontab -
    echo "installed: the database is backed up every day at $at (server time); log: $PWD/.deploy/backup.log"
    echo "try it now with: bash scripts/backup.sh daily"
    ;;
  remove)
    if ! has_line "$begin"; then echo "the daily backup is not installed"; exit 0; fi
    others | crontab -
    echo "removed the daily backup from the crontab"
    ;;
  status)
    if has_line "$begin"; then
      BEGIN_LINE=$begin awk '$0 == ENVIRON["BEGIN_LINE"] { getline; print; exit }' <<< "$table"
    else
      echo "the daily backup is not installed"
    fi
    age_of_last=$(daily_backup_age)
    if [ -n "$age_of_last" ]; then echo "last daily backup finished $age_of_last hours ago"
    else echo "no daily backup has ever finished"; fi
    if [ -f .deploy/backup.log ]; then echo "--- .deploy/backup.log"; tail -n 20 .deploy/backup.log; fi
    ;;
esac
