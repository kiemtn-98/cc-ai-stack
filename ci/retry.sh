# shellcheck shell=bash
# Sourced by ci/exercise-project.sh, for steps that fail when an outside registry does.
# Usage: retry <attempts> <command...>. RETRY_DELAY is the wait between attempts in seconds.
retry() {
  local attempts=$1 attempt=1 status
  shift
  until "$@"; do
    status=$?
    [ "$attempt" -lt "$attempts" ] || return "$status"
    echo "retry: attempt $attempt of $attempts failed with status $status: $*" >&2
    attempt=$((attempt + 1))
    sleep "${RETRY_DELAY:-30}"
  done
}
