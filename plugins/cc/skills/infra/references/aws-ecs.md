# Pipeline for `aws-ecs` (Terraform)

`scaffold` (or `add deploy aws-ecs`) generates `infra/terraform/{bootstrap,modules/app,envs/<env>}`, `scripts/{aws-deploy,aws-rollback,aws-lib}.sh`, `.github/workflows/{deploy,terraform}.yml` and `docs/runbook-deploy.md` with the commands and the one-time setup. `infra.md` records the project's own values and links to that runbook instead of copying it.

Two paths, kept apart on purpose:

- **Infrastructure**: a person runs `terraform apply` per environment after reading the plan. CI only runs `fmt`, `validate`, `tflint` and `terraform test` (mock provider, no AWS account). The agent never holds credentials able to create infrastructure and never runs `apply` or `destroy`.
- **Releases**: `scripts/aws-deploy.sh <env> <image-tag>`, run by GitHub Actions with OIDC (no access key in GitHub) or by hand. `dev-deploy` uses the same command.

Shape: VPC (2 AZs), ALB, ECS Fargate (api, web; Service Connect gives the api the name `api:3001`), RDS PostgreSQL, ECR (immutable tags), Secrets Manager, CloudWatch logs (30 days), one IAM deploy role per environment (trust limited to `repo:<owner>/<repo>:environment:<env>`). `dev` may serve plain HTTP on the ALB DNS name; other environments need a `domain` (or `allow_plain_http`). Non-dev environments are protected: deletion protection, final snapshot, `prevent_destroy` on the database.

1. `push` to `main` deploys `dev`; a `v*` tag or a manual run deploys `prod` **only** when the repository variable `PROD_DEPLOY` is `github`. Required reviewers on the GitHub Environment are the only approval of `prod`: a private repository has them on Enterprise only (public repositories on every plan), and on Free it has no environments at all. Without reviewers, `prod` is deployed by hand (`docs/runbook-deploy.md`): write in `docs/infra.md` that the manifest gets `infra.pipelineEnvs: [dev]` on approval, which takes `prod` out of the workflow; it stays in `infra.envs`, and Terraform still makes it. If the user has not said which applies, do not stop to ask: write the plan with `prod` by hand and list the question as an open item. `aws-deploy.sh` refuses a `NAME_PREFIX` of another environment.
2. The job builds api and web, tags with the short SHA and pushes to ECR (an image that exists is not pushed again).
3. `aws-deploy.sh`: checks the images, **takes an RDS snapshot** and waits, registers new task definitions (image only), runs the one-off `db-role` task (`prepare`), **runs the migrations in a one-off task** (Spring Boot: Flyway through the `migrate` profile of the same image; Gin: goose through `/app/api migrate`), runs `db-role` again (`enable`), updates `api` then `web`, waits for stability, checks `/api/health` and `/`, keeps the 5 newest `predeploy` snapshots. A failed migration leaves the old release running; the database is never rolled back automatically.
4. `aws-rollback.sh <env> [image-tag]` changes the image only. Restoring a snapshot is a separate runbook step with the user's confirmation, into a new instance.

Two database accounts: `app` owns the data and runs the migrations; the API connects as `app_api`, which only reads and writes rows. Terraform generates both passwords into Secrets Manager; the `db-role` task creates and maintains `app_api`, since the database is only reachable from the tasks.

## First-time checklist to put in `docs/infra.md`

- An AWS account, a person with permission to create VPC, IAM, RDS, ECS, ECR (not the agent).
- `bootstrap` once per account (state bucket, OIDC provider); keep its local state file.
- Per environment: edit `terraform.tfvars` (`github_repository`, `domain`, sizes), `terraform init -backend-config=...`, read `plan`, `apply`.
- GitHub Environment variables from `terraform output -json github_variables`; required reviewers and then `PROD_DEPLOY=github` for `prod` from GitHub.
- DNS and ACM when there is a domain; the Sentry DSN secret when Sentry is on.

## What the module does not do (list as options, not as facts)

No cross-region backup copy, no retention beyond the 7 days of RDS automated backups plus the `predeploy` snapshots, no CloudWatch alarms or alerting, no WAF, no autoscaling, no custom JWT or application secret (add the secret and its IAM policy yourself). Tested restore: nobody has run one until the project's own restore test is dated in `docs/infra.md`.

## Cost table (write it with the date the prices were checked)

Rough us-east-1 figures from the plan of phase 5a: `dev` 45-55 USD a month (ALB about 18, two small tasks about 18, RDS `db.t4g.micro` with 20 GB about 15, logs, ECR and secrets a few); `prod` adds a NAT gateway (about 33) and Multi-AZ RDS if enabled (about +15). Check the current prices before writing the table.

## Sentry

An empty DSN turns reporting off. The backend DSN is the secret `<name>/<env>/sentry-dsn` in Secrets Manager (filled by the user); the browser DSN is a GitHub variable built into the web image.

The api task has 512 MiB (a Go api too), or 1024 MiB for a Spring Boot api (set per environment in `terraform.tfvars` as `api_memory`; about 4-5 USD a month more for `dev`). Startup of the JVM on 0.25 vCPU is slower than Node or Python: the 60 s grace period of the service has not been tried on a real account.
