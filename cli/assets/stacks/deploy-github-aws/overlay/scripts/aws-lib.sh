# shellcheck shell=bash
# Shared by scripts/aws-deploy.sh and scripts/aws-rollback.sh; sourced, not run.
# Needs the aws CLI (v2), jq and curl. Credentials come from the environment (GitHub Actions assumes the deploy role of the
# environment with OIDC; by hand, use `aws sso login` or similar).
#
# Variables, all from `terraform output -json github_variables` (see docs/runbook-deploy.md):
#   AWS_REGION ECS_CLUSTER ECR_PREFIX DB_INSTANCE_ID APP_URL NAME_PREFIX DESIRED_COUNT

# Without this, a failure inside $(...) does not stop the function: it would go on with an empty value.
shopt -s inherit_errexit

die() { echo "error: $*" >&2; exit 1; }
say() { printf '\n==> %s\n' "$*"; }

check_environment() {
  [[ ${1:-} =~ ^[a-z][a-z0-9-]*$ ]] || die "invalid environment"
}

check_tag() {
  [[ ${1:-} =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]] || die "invalid image tag"
}

load_config() {
  local name
  for name in AWS_REGION ECS_CLUSTER ECR_PREFIX DB_INSTANCE_ID APP_URL NAME_PREFIX; do
    [ -n "${!name:-}" ] || die "$name is not set (see docs/runbook-deploy.md: GitHub Environment variables)"
  done
  [[ $ECR_PREFIX =~ ^[0-9]+\.dkr\.ecr\.[a-z0-9-]+\.amazonaws\.com/[a-z0-9._/-]+$ ]] || die "ECR_PREFIX looks like <account>.dkr.ecr.<region>.amazonaws.com/<name>-<env>"
  [[ $NAME_PREFIX =~ ^[a-z][a-z0-9-]*$ ]] || die "invalid NAME_PREFIX"
  export AWS_DEFAULT_REGION=$AWS_REGION AWS_PAGER=""
  DESIRED_COUNT=${DESIRED_COUNT:-1}
  [[ $DESIRED_COUNT =~ ^[0-9]+$ ]] || die "DESIRED_COUNT must be a number"
  APP_URL=${APP_URL%/}
}

# Terraform names everything <name>-<environment>. Variables of another environment (GitHub repository variables are
# shared by every run) must not be used under this one's name.
check_target() {
  local hint="nothing was changed (see docs/runbook-deploy.md)"
  [[ $NAME_PREFIX == *-"$1" ]] || die "NAME_PREFIX '$NAME_PREFIX' does not belong to '$1'; $hint"
  [ "$ECS_CLUSTER" = "$NAME_PREFIX" ] || die "ECS_CLUSTER '$ECS_CLUSTER' is not '$NAME_PREFIX'; $hint"
  [ "$DB_INSTANCE_ID" = "$NAME_PREFIX" ] || die "DB_INSTANCE_ID '$DB_INSTANCE_ID' is not '$NAME_PREFIX'; $hint"
  [ "${ECR_PREFIX#*/}" = "$NAME_PREFIX" ] || die "ECR_PREFIX '$ECR_PREFIX' does not end with '/$NAME_PREFIX'; $hint"
}

# ECR_PREFIX is <registry>/<repository prefix>; the repositories are <repository prefix>-api and -web.
image_uri() { echo "$ECR_PREFIX-$1:$2"; }
repository_name() { local path=${ECR_PREFIX#*/}; echo "$path-$1"; }

# Fails unless both images of the tag are in ECR. Tags are immutable, so a tag that exists is the build that was pushed.
require_images() {
  local app
  for app in api web; do
    aws ecr describe-images --repository-name "$(repository_name "$app")" --image-ids "imageTag=$1" > /dev/null 2>&1 \
      || die "image $(image_uri "$app" "$1") is not in ECR; the build step of the workflow pushes it"
  done
}

# The task definition (ARN) a service runs now, and its image tag.
service_task_definition() {
  aws ecs describe-services --cluster "$ECS_CLUSTER" --services "$1" --query 'services[0].taskDefinition' --output text
}
image_tag_of() {
  local image
  image=$(aws ecs describe-task-definition --task-definition "$1" --query 'taskDefinition.containerDefinitions[0].image' --output text)
  echo "${image##*:}"
}

# Registers a copy of a task definition whose container $2 runs image $3; prints the new ARN.
register_with_image() {
  local file arn
  file=$(mktemp)
  aws ecs describe-task-definition --task-definition "$1" --query taskDefinition --output json \
    | jq --arg name "$2" --arg image "$3" '
        del(.taskDefinitionArn, .revision, .status, .requiresAttributes, .compatibilities, .registeredAt, .registeredBy, .deregisteredAt)
        | .containerDefinitions |= map(if .name == $name then .image = $image else . end)' > "$file"
  arn=$(aws ecs register-task-definition --cli-input-json "file://$file" --query taskDefinition.taskDefinitionArn --output text)
  rm -f "$file"
  [ -n "$arn" ] && [ "$arn" != None ] || return 1
  echo "$arn"
}

# The secret of DATABASE_URL in the latest task definition of a family.
database_secret_of() {
  aws ecs describe-task-definition --task-definition "$1" --query "taskDefinition.containerDefinitions[0].secrets[?name=='DATABASE_URL'].valueFrom" --output text
}

# Runs a one-off task of task definition $1 (container $2) on the network $3, with the container overrides $4 when given,
# and waits for it. Sets task, task_id and exit_code (None when the container never ran). Returns 1 when it could not
# start (the reasons are in task_failures) and 2 when it is still running after MIGRATION_MAX_WAITS waits of 10 minutes.
# shellcheck disable=SC2034  # the callers read these variables
run_one_off() {
  local run waited=0 overrides=()
  [ -z "${4:-}" ] || overrides=(--overrides "$4")
  run=$(aws ecs run-task --cluster "$ECS_CLUSTER" --task-definition "$1" --launch-type FARGATE --count 1 --network-configuration "$3" "${overrides[@]}" --output json)
  task_failures=$(echo "$run" | jq -c .failures)
  [ "$task_failures" = '[]' ] || return 1
  task=$(echo "$run" | jq -r '.tasks[0].taskArn')
  task_id=${task##*/}
  # The waiter gives up after about 10 minutes; a migration can take longer, and it must never run twice at once.
  until aws ecs wait tasks-stopped --cluster "$ECS_CLUSTER" --tasks "$task"; do
    [ "$(aws ecs describe-tasks --cluster "$ECS_CLUSTER" --tasks "$task" --query 'tasks[0].lastStatus' --output text)" != STOPPED ] || break
    waited=$((waited + 1))
    [ "$waited" -lt "${MIGRATION_MAX_WAITS:-6}" ] || return 2
    echo "the task of $2 is still running; waiting"
  done
  exit_code=$(aws ecs describe-tasks --cluster "$ECS_CLUSTER" --tasks "$task" --query 'tasks[0].containers[0].exitCode' --output text)
}

# The last lines of the log of the one-off task of container $1.
task_log() {
  aws logs get-log-events --log-group-name "/ecs/$NAME_PREFIX/$1" --log-stream-name "$1/$1/$task_id" --limit 50 \
    --query 'events[].message' --output text 2>&1 | tail -n 50 || true
}

# Points a service at a task definition. A service Terraform created has zero tasks: the first deploy starts DESIRED_COUNT.
update_service() {
  local count
  count=$(aws ecs describe-services --cluster "$ECS_CLUSTER" --services "$1" --query 'services[0].desiredCount' --output text)
  [ "$count" -gt 0 ] 2> /dev/null || count=$DESIRED_COUNT
  aws ecs update-service --cluster "$ECS_CLUSTER" --service "$1" --task-definition "$2" --desired-count "$count" > /dev/null
}

# Waits until both services are steady, then checks they run the task definitions $1 (api) and $2 (web): when the deployment circuit breaker rolls a
# service back, it becomes steady on the OLD task definition, which must not count as success.
wait_for_services() {
  aws ecs wait services-stable --cluster "$ECS_CLUSTER" --services api web || return 1
  [ "$(service_task_definition api)" = "$1" ] && [ "$(service_task_definition web)" = "$2" ]
}

# Checks the API and the home page the way a visitor reaches them.
health_check() {
  local delay=${HEALTH_RETRY_DELAY:-5}
  curl --fail --silent --show-error --retry "${HEALTH_RETRIES:-30}" --retry-all-errors --retry-delay "$delay" "$APP_URL/api/health" | jq -e '.status == "ok"' > /dev/null || return 1
  curl --fail --silent --show-error --retry "${HEALTH_RETRIES:-30}" --retry-all-errors --retry-delay "$delay" --output /dev/null "$APP_URL/"
}
