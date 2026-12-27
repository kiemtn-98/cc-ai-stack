# Deploy runbook: {{name}}

Generated for `infra.target: aws-ecs` (ECS Fargate, RDS PostgreSQL, Terraform). The environments, secrets and approvals of this project are in `docs/infra.md`; the general parts of `docs/runbook.md` still apply.

> **Not yet run on a real AWS account.** The Terraform and the scripts are checked without AWS (`validate`, `terraform test`, a fake `aws` CLI). Run the first `terraform apply` in a sandbox account and read every plan; report anything that fails.

Two separate things, on purpose:

- **Infrastructure** (`infra/terraform`): a person runs `terraform apply`, after reading the plan. CI never applies.
- **Releases** (`scripts/aws-deploy.sh`): GitHub Actions (`.github/workflows/deploy.yml`) runs it with OIDC, no access key stored; by hand you run the same script. The services' task definitions belong to this script, so a later `terraform apply` does not pull the services back to an old image.

You need: an AWS account, `terraform` (>= 1.11) or `tofu`, the `aws` CLI v2, `jq`, `gh`. Costs are in `docs/infra.md`; roughly 45-55 USD a month for `dev`{{#if prodByHand}}, more for `prod` with a NAT gateway{{/if}}.

{{#if prodPipeline}}## Who can deploy `prod` from GitHub

Private repositories do not get every protection on every GitHub plan (public repositories get all of them):

| Private repository on | Environments, their secrets and variables | Required reviewers |
|---|---|---|
| Free | no | no |
| Pro, Team | yes | no |
| Enterprise | yes | yes |

So `prod` is **not** deployed from GitHub unless the repository variable `PROD_DEPLOY` is `github` (Settings, Secrets and variables, Actions, Variables; or `gh variable set PROD_DEPLOY --body github`). Set it only when a required reviewer protects the `prod` environment. Without it, a `v*` tag ends with a warning and a manual `prod` run fails; deploy `prod` by hand. Never put the `prod` key in a repository secret: every run can read it, and nobody approves it.

On a plan without environments there is one set of repository variables, so GitHub can deploy one environment only (`dev`); `aws-deploy.sh` refuses a `NAME_PREFIX` of another one. Whether the deploy role can be assumed from such a repository has not been checked.

{{/if}}## First time

1. **Bootstrap** (once per AWS account, your own credentials): `cd infra/terraform/bootstrap && terraform init && terraform apply`. It makes the state bucket and the GitHub OIDC provider (set `create_github_oidc_provider=false` when the account already has one). **Keep `terraform.tfstate` of this folder**: it is the only record of those resources.
2. **Per environment** (`dev`{{#if prodByHand}}, then `prod`{{/if}}): edit `infra/terraform/envs/<env>/terraform.tfvars` (at least `github_repository` as `owner/repo`; `domain` and `hosted_zone_id` for HTTPS). Then:
   ```
   cd infra/terraform/envs/<env>
   terraform init -backend-config="bucket=<state_bucket output of bootstrap>" -backend-config="region=<region>"
   terraform plan      # read it
   terraform apply
   ```
   The services start with zero tasks; the first deployment starts them.
3. **GitHub variables**, per environment (the output of the apply is the source): 
   `terraform output -json github_variables | jq -r 'to_entries[] | "\(.key)=\(.value)"' | gh variable set --env <env> -f -`
   {{#if prodPipeline}}For `prod` from GitHub, turn on **required reviewers** in Settings, Environments, then set `PROD_DEPLOY` (above): the reviewers are the only approval of `prod`, because a branch rule of the environment checks the branch that started the run, not the `ref` input of a manual run. {{/if}}{{#if prodOnlyByHand}}Skip `prod`: export its values in your own shell when you deploy it by hand. {{/if}}{{#if noProdPipeline}}On a GitHub plan without environments (Free, private repository) set repository variables instead, for one environment only: `aws-deploy.sh` refuses a `NAME_PREFIX` of another one. Whether the deploy role can be assumed from such a repository has not been checked. {{/if}}With Sentry, the browser DSN (`NEXT_PUBLIC_SENTRY_DSN` or `VITE_SENTRY_DSN`) is a repository variable: it is built into the web image.
4. **Sentry** (if enabled): put the DSN in the secret `<name>/<env>/sentry-dsn` in Secrets Manager before the first deployment.
5. **HTTPS**: with `domain` set, the apply waits for the ACM certificate, which validates through the hosted zone. Without a domain the app answers over HTTP on the DNS name of the load balancer (`app_url` output); only `dev` may do that unless `allow_plain_http = true`.

## Deploy

- Automatic: a push to `main` deploys {{#if devPipeline}}`dev`{{/if}}{{#if noDevPipeline}}nothing (`dev` is not deployed from GitHub){{/if}}{{#if prodPipeline}}; a `v*` tag deploys `prod` after approval, only with `PROD_DEPLOY=github`{{/if}}.
{{#if prodOnlyByHand}}- `prod` of this project is deployed by hand only (last point of this list): a `v*` tag deploys nothing and Actions does not offer `prod`. If it was ever deployed from GitHub, delete its secrets and variables there: a run on an older commit still uses the workflow of that commit.
{{/if}}- Manual run: Actions, `deploy`, "Run workflow", choose the environment.
- By hand: with credentials for the environment and its variables exported, `bash scripts/aws-deploy.sh <env> <image-tag>`. The images must already be in ECR. Every environment has its own repositories, so {{#if prodByHand}}for `prod` by hand {{/if}}log in (`aws ecr get-login-password | docker login --username AWS --password-stdin <registry>`), then `docker build --platform linux/amd64 --provenance=false -f apps/api/Dockerfile -t <ECR_PREFIX>-api:<image-tag> .` and `docker push`, and the same with `apps/web/Dockerfile` for `-web` (add the `--build-arg` values that `deploy.yml` passes).

The script: checks the images, **takes an RDS snapshot** (`<name>-<env>-predeploy-<tag>`) and waits for it, registers new task definitions (only the image changes), **prepares the database account of the API**, **runs the migrations in a one-off task** and stops if they fail, **enables the account**, updates `api` then `web`, waits until they are stable, and checks `/api/health` and the home page. It keeps the 5 newest `predeploy` snapshots and never deletes automatic snapshots or yours.

## Database accounts

| Account | Used by | May |
|---|---|---|
| `app` | the migrations and the `db-role` task | everything in the database; it owns the tables |
| `app_api` | the API | read, add, change and delete rows; nothing else |

Terraform generates both passwords into Secrets Manager (`database-url` and `api-database-url`); nobody types them. The database is only reachable from the tasks, so each deploy runs the one-off `db-role` task (`infra/terraform/modules/app/db-role.sh`) before the migrations (create the account, grant it the data) and after them (set the password, let it log in, sign in once to check). If either fails, the services are not changed. Log: `aws logs tail /ecs/<NAME_PREFIX>/db-role`.

- Schema changes go in a migration: the API cannot create, alter, drop or truncate a table, or refresh a materialized view.
- A table the API may only add to: `REVOKE UPDATE, DELETE ON <table> FROM app_api` in its migration. The account does not exist on a developer machine or in CI, so guard it: `DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_api') THEN REVOKE UPDATE, DELETE ON <table> FROM app_api; END IF; END $$;`
- A snapshot holds the accounts and their rights, but the two secrets hold the address of the database: see "Backup and restore" below.

**An environment made before `app_api`** (after `cc-ai-stack update`):

1. Merge the Terraform module and `scripts/` together. The next deploy stops with a message and the old release keeps running.
2. `terraform plan`, check that the database is not replaced, then `terraform apply`.
3. Deploy again. It creates `app_api`, grants it the existing data and moves the API to it. Do `dev` first.
4. `update` never writes to `envs/`, so to be able to rotate the password of `app_api` later, add this to `envs/<env>/main.tf`, `api_db_password_version = var.api_db_password_version` to its `module "app"` block, and the value to `terraform.tfvars`. Without these lines the value in `terraform.tfvars` is ignored (Terraform only warns):
   ```hcl
   variable "api_db_password_version" {
     type    = number
     default = 1
   }
   ```

Do not apply the new module while `scripts/aws-deploy.sh` is the old one: the old script would start an API whose account does not exist yet. To go back to one account, revert the module, apply, and deploy with the old script; `app_api` stays in the database until you drop it. The apply removes the secret the running API reads, so **deploy at once**: until then a task that starts fails. Outside `dev` the removed secret keeps its name for 7 days; to apply the new module again within that time, first `aws secretsmanager restore-secret --secret-id <name>/<env>/api-database-url` and `terraform import module.app.aws_secretsmanager_secret.api_database_url <its ARN>`.

## Check after deploying

- `aws ecs describe-services --cluster <ECS_CLUSTER> --services api web --query 'services[].[serviceName,runningCount,desiredCount]'`
- `curl -fsS <APP_URL>/api/health` returns `ok`; open the home page.
- Logs: `aws logs tail /ecs/<NAME_PREFIX>/api --follow`.

## Roll back

`bash scripts/aws-rollback.sh <env> [image-tag]` puts `api` and `web` back on the previous image (or the tag you name). **It never touches the database.** If the last migration is not compatible with the old image, restore the data too (below) and decide with the team first. The ECS circuit breaker already rolls a service back by itself when its new tasks never become healthy; the deploy then fails.

## If a migration fails

The deploy stops before the services change, so the old release keeps running. The error and the last log lines are printed; the full log: `aws logs tail /ecs/<NAME_PREFIX>/migrate`.

- Prisma (NestJS): every later deploy is refused (error `P3009`) until the failure is resolved. Undo by hand anything the migration changed, then mark it rolled back with a one-off task of the `migrate` family and the command `node_modules/.bin/prisma migrate resolve --rolled-back <migration-name>` (`aws ecs run-task --overrides` on the `migrate` container), or from a machine that can reach the database.
- Alembic (FastAPI): the migration runs in a transaction and is undone. Fix it and deploy again. Statements that cannot run in a transaction (such as `CREATE INDEX CONCURRENTLY`) are the exception: check them by hand.
- Flyway (Spring Boot): on PostgreSQL the migration runs in a transaction and is undone, and nothing is recorded, so no repair is needed. Fix the file and deploy again. Statements that cannot run in a transaction (such as `CREATE INDEX CONCURRENTLY`) are the exception: check them by hand. Never edit a migration that was already applied (the checksum no longer matches and the next deploy is refused): add a new `V<n>__name.sql`.
{{#if goose}}- goose (Gin): on PostgreSQL each migration runs in a transaction and is undone, and nothing is recorded in `goose_db_version`, so no repair is needed. Fix the file and deploy again. A statement that cannot run in a transaction (such as `CREATE INDEX CONCURRENTLY`) needs `-- +goose NO TRANSACTION` and is the exception: check it by hand. goose does not compare the content of a migration that was already applied, so never edit one: add a new `<number>_name.sql` (the next number, five digits). Migrations only go forward; there is no `Down`.
{{/if}}
{{#if authModule}}## Sign-in

The API signs the access tokens with `JWT_SECRET` and does not start without it. Terraform generates one per environment into the secret `<name>/<env>/jwt-secret`; it is not in the state, and nobody has to type it.

When sign-in is added to a project that already runs, `terraform apply` every environment **before** the first release with it: `aws-deploy.sh` stops before it changes anything while the api task definition has no `JWT_SECRET`.

- To rotate it, raise `jwt_secret_version` in `terraform.tfvars`, apply, then deploy. Signed-in users stay signed in: the web app renews its access token with a refresh token that does not depend on the secret. To sign everyone out, also delete the rows of the table `refresh_tokens`.
- `auth_registration = "closed"` in `terraform.tfvars` refuses new accounts (apply, then deploy). Anyone can register while it is empty.
- Without a domain the site is plain HTTP: passwords and cookies cross the network unencrypted. Set a domain before real users sign in.
- Sign-in attempts are limited to 10 per 15 minutes for one address and email, counted in the memory of one api task: with more than one task the limit is per task.

{{/if}}## Backup and restore

- Each deploy snapshots the database first. RDS also keeps automatic backups (7 days).
- Restore **replaces the data**: do it only after confirming with the owner. A snapshot restores into a **new** instance (`aws rds restore-db-instance-from-db-snapshot`), then you point the environment at it; do not restore over the live one. The new instance has another address: change it in **both** secrets, `database-url` and `api-database-url` (the `db-role` task refuses two different databases), then deploy, which also sets the current password of `app_api` in the restored data. A snapshot taken before `app_api` existed gets the account at that deploy. Try it with a scratch instance before you need it, and write the date in `docs/infra.md`.
- Never run `terraform destroy` on `staging` or `prod`: the database has `deletion_protection` and `prevent_destroy` on purpose. For `dev`, turn `deletion_protection` off in `terraform.tfvars`, apply, then destroy.

## Changing the infrastructure

- Always read `terraform plan`. A change to the module can **replace** resources (the database, the load balancer): look for `-/+` and `must be replaced`.
- The passwords of the database are not in the Terraform state (write-only attributes). To rotate the one of `app`, raise `db_password_version` in `terraform.tfvars` and apply. To rotate the one of `app_api`, raise `api_db_password_version`, apply, and **deploy at once**: until the deploy has set the new password, an API task that starts cannot sign in, and from then until the new tasks run, the old ones cannot open new connections. Do it when few people use the app.
- `cc-ai-stack update` rewrites `infra/terraform/modules` and `bootstrap`, never `envs/`. Run `terraform plan` after it.

## Variables and secrets (names only)

GitHub Environment variables: `AWS_REGION`, `AWS_ROLE_ARN`, `ECS_CLUSTER`, `ECR_PREFIX`, `DB_INSTANCE_ID`, `APP_URL`, `DESIRED_COUNT`, `NAME_PREFIX`. Secrets Manager: `<name>/<env>/database-url` and `<name>/<env>/api-database-url` (made by Terraform), `<name>/<env>/sentry-dsn`{{#if authModule}}, `<name>/<env>/jwt-secret` (made by Terraform){{/if}}. No AWS key is stored in GitHub.
