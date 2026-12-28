# shellcheck shell=bash
# Sourced by the CI scripts, for steps that fail when an outside registry does.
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

# Pulls an image before the step that runs it, so that only the download is retried. An official image of Docker Hub
# is also in public.ecr.aws: each of the two is the other's fallback, as a download quota does not pass in a minute.
# Usage: pull_image <image>
pull_image() {
  local image=$1 other
  if docker image inspect "$image" > /dev/null 2>&1; then return 0; fi
  if retry 3 docker pull -q "$image"; then return 0; fi
  case $image in
    public.ecr.aws/docker/library/*) other=${image#public.ecr.aws/docker/library/} ;;
    */*) return 1 ;;
    *) other=public.ecr.aws/docker/library/$image ;;
  esac
  retry 3 docker pull -q "$other" && docker tag "$other" "$image"
}
