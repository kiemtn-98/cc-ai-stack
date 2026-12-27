# Pipeline for `vps-compose`

`scaffold` generates the files (`docker-compose.prod.yml`, `Caddyfile`, `.env.prod.example`, `scripts/{deploy,backup,backup-cron,rollback,db-role,ci-deploy}.sh`, `.github/workflows/deploy.yml`) and `docs/runbook-deploy.md` with the commands and the one-time setup. `infra.md` records the project's own values and links to that runbook instead of copying it.

One deploy path: `scripts/deploy.sh <env> <image-tag>` runs **on the server**; GitHub Actions calls it over ssh, and `dev-deploy` uses the same command. The agent never holds a production key.

1. `push` to `main` deploys `dev`. `workflow_dispatch` or a `v*` tag deploys `prod` **only** when the repository variable `PROD_DEPLOY` is `github`; `deploy.sh` also refuses an environment other than `DEPLOY_ENV` in the server's `.env`. Decide how `prod` is deployed with "Who can deploy prod" below, before designing the rest. With `infra.pipelineEnvs` in the manifest, the workflow has only those environments: without `prod` there, no tag, choice or `PROD_DEPLOY` exists for it.
2. Build api and web images, tag with the short SHA, push to GHCR with `GITHUB_TOKEN`.
3. On the server: lock, record the running tag, pull, **back up the database and check the dump is readable**, run migrations (the one-off `migrate` service: `prisma migrate deploy` for NestJS, `alembic upgrade head` for FastAPI, `java -jar app.jar --spring.profiles.active=migrate` for Spring Boot: Flyway, `/app/api migrate` for Gin: goose; each only in this step and never when the app starts), `up -d --wait`, health check through the reverse proxy. A failure after migration prints rollback steps; the database is never rolled back automatically.
4. A migration that fails leaves the old containers running. Prisma then refuses later deploys until `prisma migrate resolve`; Alembic, Flyway and goose undo the transaction. `docs/runbook-deploy.md` has the commands.
5. Rollback changes the image only. Restoring data is a separate runbook step that needs the user's confirmation.
6. Two database accounts: `app` owns the data and runs migrations, backups and restores; the API connects as `app_api`, which only reads and writes rows (`scripts/db-role.sh`). A restore goes through `db-role.sh restore`, not a plain `pg_restore`.
7. Never `docker compose down -v`. The database port is never published; only the proxy listens on 80/443.
8. Backups: every deploy dumps the database, and `scripts/backup-cron.sh install`, run once by the operator, adds a daily one. The copy off the server (`rsync` or `rclone`) is encrypted with an `age` public key; the operator keeps the secret key off the server. In `infra.md` write where the copies go, who holds the key, how a stopped backup is noticed (`BACKUP_PING_URL`), and that none of it is on until those steps are done.

The web container is a Node server on port 3000 for Next.js and Nuxt, and nginx with static files on port 80 for React + Vite and Vue + Vite. Nuxt fixes `API_URL` when the image is built.

## Who can deploy prod

This depends on whether the repository is public or private and on its GitHub plan. If the user has not said, do not stop to ask: still write `docs/infra.md` with `prod` deployed by hand, list the question as an open item and ask it together with the approval.

| Repository | `prod` |
|---|---|
| Public, or private on Enterprise | From GitHub: environment `prod` with required reviewers, then `PROD_DEPLOY=github` |
| Private on Pro or Team (no required reviewers) | By hand from the operator's machine (`docs/runbook-deploy.md`). From GitHub only if the user accepts that nothing approves it; record that in `infra.md` |
| Private on Free (no environments at all) | By hand. `dev` uses repository secrets and variables |

When `prod` is deployed by hand, write in `docs/infra.md` that the manifest gets `infra.pipelineEnvs: [dev]` on approval (every environment but `prod`). It is not the list of environments: `prod` stays in `infra.envs`.

Never put the `prod` key or host in a repository secret or variable: every run can read it and nobody approves it.

## First-time checklist to put in `docs/infra.md`

- VPS with Docker (Ubuntu LTS, Docker >= 24, x86_64), a deploy user and an ssh key.
- GitHub, for each environment deployed from GitHub: secrets `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS`; variables `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PATH` (per Environment; repository level only on a plan without environments, for `dev` alone). For `prod` from GitHub: required reviewers, then the repository variable `PROD_DEPLOY=github`.
- `.env` on the server, created once by the user (`POSTGRES_PASSWORD`, `API_DB_PASSWORD`, `DEPLOY_ENV`, `DOMAIN`, `SENTRY_DSN` if used).
- Private GHCR image: `docker login ghcr.io` on the server with a `read:packages` token.
- Point DNS at the server first, then set `DOMAIN` (empty means plain HTTP).

## Sentry (`infra.observability: sentry`)

The scaffold adds the SDK to both apps. Record in `docs/infra.md`:

- An empty DSN turns reporting off. Use one DSN per app (backend and web), each from its own Sentry project.
- Backend: `SENTRY_DSN` in `.env` on the server (the Next.js and Nuxt servers read the same variable).
- Browser: `NEXT_PUBLIC_SENTRY_DSN`, `NUXT_PUBLIC_SENTRY_DSN` or `VITE_SENTRY_DSN` is fixed when the image is built. Set it as a GitHub **repository** variable, not an Environment one: the build job has no environment, so every environment gets the same browser DSN.
- By default only the error with its message, the stack and the URL without its query are sent: no bodies, headers, cookies, user data or breadcrumbs (the `sentry-options` file, `observability.py` for FastAPI). Error messages go as they are, so do not put personal data or secrets in them.
- Not set up: source map upload (needs an auth token), performance tracing and alerts. List them as optional steps.
