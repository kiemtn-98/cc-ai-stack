# shellcheck shell=bash
# The fake VPS of the deploy tests: a registry and a server with sshd and Docker, both in containers.
# Sourced by ci/deploy-e2e.sh and ci/deploy-upgrade-e2e.sh. Needs docker, ssh, curl and jq.
# Every container and network is named cc-e2e-* and removed on exit, with the Docker volume of the server.
# E2E_KEEP_VOLUME=1 keeps that volume instead, under a name of its own for every run: for a developer's machine where
# a script must not delete Docker volumes. Remove them by hand: docker volume ls -q | grep cc-e2e-vps-docker-

vps_context=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=../retry.sh
. "$vps_context/../retry.sh"
work=$(mktemp -d)
ssh_port=${E2E_SSH_PORT:-2222}
http_port=${E2E_HTTP_PORT:-8080}
registry_port=${E2E_REGISTRY_PORT:-5000}
vps_volume=cc-e2e-vps-docker
if [ -n "${E2E_KEEP_VOLUME:-}" ]; then vps_volume=$vps_volume-$$; fi

say() { printf '\n==> %s\n' "$*"; }
fail() { echo "FAIL: $*" >&2; exit 1; }
cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then docker logs --tail 80 cc-e2e-vps 2>&1 || true; fi
  docker rm -f cc-e2e-vps cc-e2e-registry > /dev/null 2>&1 || true
  docker network rm cc-e2e-net > /dev/null 2>&1 || true
  if [ -z "${E2E_KEEP_VOLUME:-}" ]; then docker volume rm "$vps_volume" > /dev/null 2>&1 || true; fi
  rm -rf "$work"
  exit "$status"
}
ssh_vps() { ssh -i "$work/key" -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$work/known_hosts" -p "$ssh_port" deploy@127.0.0.1 "$@"; }

start_vps() {
  trap cleanup EXIT
  say "registry and fake VPS"
  ssh-keygen -q -t ed25519 -N '' -f "$work/key"
  pull_image registry:2
  pull_image docker:dind
  docker network create cc-e2e-net > /dev/null
  docker run -d --name cc-e2e-registry --network cc-e2e-net --network-alias registry -p "127.0.0.1:$registry_port:5000" registry:2 > /dev/null
  retry 3 docker build -q -t cc-e2e-vps "$vps_context" > /dev/null
  docker run -d --name cc-e2e-vps --privileged --network cc-e2e-net -v "$vps_volume:/var/lib/docker" \
    -p "127.0.0.1:$ssh_port:22" -p "127.0.0.1:$http_port:80" -e AUTHORIZED_KEY="$(cat "$work/key.pub")" cc-e2e-vps > /dev/null

  for _ in $(seq 1 60); do ssh-keyscan -p "$ssh_port" 127.0.0.1 2> /dev/null > "$work/known_hosts" && [ -s "$work/known_hosts" ] && break; sleep 1; done
  [ -s "$work/known_hosts" ] || fail "sshd did not come up"
  for _ in $(seq 1 60); do ssh_vps 'docker info > /dev/null 2>&1' && break; sleep 1; done
  ssh_vps 'docker info > /dev/null' || fail "the Docker daemon in the fake VPS did not start"

  export DEPLOY_HOST=127.0.0.1 DEPLOY_PORT=$ssh_port DEPLOY_USER=deploy DEPLOY_PATH=/home/deploy/app
  export IMAGE_PREFIX=registry:5000/app SSH_PRIVATE_KEY SSH_KNOWN_HOSTS
  SSH_PRIVATE_KEY=$(cat "$work/key"); SSH_KNOWN_HOSTS=$(cat "$work/known_hosts")
}
