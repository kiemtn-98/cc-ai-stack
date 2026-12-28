# Deploy runbook: {{name}}

Generated for `infra.target: vps-compose`. The environments, secrets and approvals of this project are in `docs/infra.md`; the general parts of `docs/runbook.md` still apply.

One deploy path: `scripts/deploy.sh` runs **on the server**. GitHub Actions (`.github/workflows/deploy.yml`) calls it over ssh; by hand you run the same script. Requirements on the server: Ubuntu LTS, Docker >= 24 with the compose plugin, `curl`, `flock`, x86_64. Ports 80 and 443 (TCP, and 443 UDP) open in the host and cloud firewall; with a `DOMAIN`, the certificate cannot be issued otherwise.

{{#if prodPipeline}}## Who can deploy `prod` from GitHub

Private repositories do not get every protection on every GitHub plan (public repositories get all of them):

| Private repository on | Environments, their secrets and variables | Required reviewers |
|---|---|---|
| Free | no | no |
| Pro, Team | yes | no |
| Enterprise | yes | yes |

So `prod` is **not** deployed from GitHub unless the repository variable `PROD_DEPLOY` is `github` (Settings, Secrets and variables, Actions, Variables; or `gh variable set PROD_DEPLOY --body github`). Set it only when a required reviewer protects the `prod` environment. Without it, a `v*` tag ends with a warning and a manual `prod` run fails; deploy `prod` by hand. Never put the `prod` key in a repository secret: every run can read it, and nobody approves it.

{{/if}}## First time (once per server)

1. Create a deploy user, add it to the `docker` group (this is close to root: use a key only for this server) and add the ssh public key.
2. Create the directory (`DEPLOY_PATH`) and `.env` from `.env.prod.example`. Set `POSTGRES_PASSWORD`, `API_DB_PASSWORD` (another password; see "Database accounts") and `DEPLOY_ENV` (`DEPLOY_ENV=dev` on the dev server{{#if prodByHand}}, `DEPLOY_ENV=prod` on the prod server{{/if}}): the script refuses any other environment. Leave `DOMAIN` empty until DNS points at the server, then set it. Over HTTPS the site tells browsers to use HTTPS only for a year (HSTS): going back to an empty `DOMAIN` locks out those who have visited.
3. If the images are private: `docker login ghcr.io` on the server with a token that has `read:packages`.
4. On GitHub, for each environment that is deployed from GitHub (where the plan has no environments, only `dev` can be: use repository secrets and variables): secrets `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS` (`ssh-keyscan -t ed25519 <host>`; add `-p <port>` when ssh is not on port 22), variables `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_PATH`, optional `DEPLOY_PORT`.{{#if prodPipeline}} For `prod` from GitHub, turn on **required reviewers**, then set `PROD_DEPLOY` (above).{{/if}}

Each environment needs its own server: the proxy takes ports 80/443, so a server runs one stack. Docker Compose names the project, its containers and its database volume after the **last directory** of `DEPLOY_PATH`. Two apps or environments that ever share a server must differ there (`/srv/app-dev` and `/srv/app-prod`, not `/srv/dev/app` and `/srv/prod/app`), or they would share one database. Do not rename the directory later: the app would start on an empty database.

## Database accounts

| Account | Used by | May |
|---|---|---|
| `app` | the migrations, `backup.sh`, restores, your own `psql` | everything: it owns the data |
| `app_api` | the API | read, add, change and delete rows; nothing else |

`scripts/db-role.sh` creates `app_api` during a deploy. `API_DB_PASSWORD` in `.env` is its password: letters, digits and `. _ ~ -` only, and not the same as `POSTGRES_PASSWORD` (`openssl rand -hex 24`).

- The API cannot change the schema: no `CREATE`, `ALTER`, `DROP` or `TRUNCATE`, and no refresh of a materialized view. Do that in a migration. A new table needs no grant.
- A table the API may only add to: `REVOKE UPDATE, DELETE ON <table> FROM app_api` in its migration. The account does not exist on a developer machine or in CI, so guard it: `DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_api') THEN REVOKE UPDATE, DELETE ON <table> FROM app_api; END IF; END $$;`
- Change the password: edit `.env` and deploy. A deploy whose migration fails leaves the old password in place.

**A server deployed before `app_api` existed:** merge the files of `cc-ai-stack update` (`docker-compose.prod.yml`, `scripts/` including the new `db-role.sh`, `.env.prod.example`: take them together), add `API_DB_PASSWORD` to `.env` on the server, then deploy as usual. The data stays. Without the variable the deploy stops before it changes anything.

A project that had already made its own `app_api` keeps its grants: the script only sets the login, the password and the default rights of new tables. It removes superuser and the like from that account.

## Deploy

- Automatic: a push to `main` deploys {{#if devPipeline}}`dev`{{/if}}{{#if noDevPipeline}}nothing (`dev` is not deployed from GitHub){{/if}}{{#if prodPipeline}}; a `v*` tag deploys `prod` after approval, only with `PROD_DEPLOY=github`{{/if}}.
{{#if prodOnlyByHand}}- `prod` of this project is deployed by hand only (see "`prod` by hand"): a `v*` tag deploys nothing and Actions does not offer `prod`. Do not put its key or host in GitHub. If it was ever deployed from GitHub, delete its secrets and variables there: a run on an older commit still uses the workflow of that commit.
{{/if}}- Manual run: Actions, `deploy`, "Run workflow", choose the environment.
- By hand on the server: `cd <DEPLOY_PATH> && IMAGE_PREFIX=ghcr.io/<owner>/<repo> bash scripts/deploy.sh <env> <image-tag>`.

{{#if prodByHand}}### `prod` by hand

From your machine, with the ssh key of the `prod` server, on the commit that already ran well on `dev`:

```
git checkout <commit>
tar -c docker-compose.prod.yml Caddyfile .env.prod.example scripts | ssh <user>@<prod-host> 'mkdir -p <DEPLOY_PATH> && tar -x -C <DEPLOY_PATH>'
ssh <user>@<prod-host> 'cd <DEPLOY_PATH> && IMAGE_PREFIX=ghcr.io/<owner>/<repo> bash scripts/deploy.sh prod <image-tag>'
```

`<image-tag>` is `git rev-parse --short=12 HEAD`. {{#if devPipeline}}The `dev` run of that commit has pushed the images.{{/if}}{{#if noDevPipeline}}A GitHub run of that commit has pushed the images.{{/if}} If none has (a project without `dev`), build and push them first, logged in to `ghcr.io` with `write:packages`: `docker build -f apps/api/Dockerfile -t ghcr.io/<owner>/<repo>-api:<image-tag> .` then `docker push`, and the same with `apps/web/Dockerfile` for `-web` (add the `--build-arg` values that `deploy.yml` passes).

{{/if}}The script locks against parallel runs, pulls the images, takes and checks a database dump (`backups/`), runs the migrations, starts the new containers, and checks `/api/health` through the proxy. If it fails before the migration, nothing changed. If it fails after, it tells you so.

## Check after deploying

- `docker compose -f docker-compose.prod.yml ps` shows every service healthy.
- `curl -fsS http(s)://<host>/api/health` returns `ok`; open the home page.
- `cat .deploy/current` is the tag you meant to deploy.
- Logs: `docker compose -f docker-compose.prod.yml logs --tail 100 api`.

## Roll back

`bash scripts/rollback.sh` returns to the image in `.deploy/previous`. **It never touches the data** (it only makes sure the account of the API can log in). If the last migration is not compatible with the old image, restore the data too (next section) and decide with the team first.

## If a migration fails

The deploy stops before the new containers start, so the old release keeps running. Read the error in the deploy log.

- Prisma (NestJS): every later deploy is refused (error `P3009`) until the failure is resolved. Undo by hand anything the migration changed, then run this in the deploy directory on the server (`.deploy/env` names the running image):
  `(set -a; . .deploy/env; docker compose -f docker-compose.prod.yml run --rm migrate node_modules/.bin/prisma migrate resolve --rolled-back <migration-name>)`
  If the very first deploy failed here, `.deploy/env` does not exist yet: run `export IMAGE_PREFIX=ghcr.io/<owner>/<repo> IMAGE_TAG=<tag>` first and leave out `. .deploy/env;`.
- Alembic (FastAPI): the migration runs in a transaction and is undone. Fix it and deploy again. Statements that cannot run in a transaction (such as `CREATE INDEX CONCURRENTLY`) are the exception: check them by hand.
- Flyway (Spring Boot): on PostgreSQL the migration runs in a transaction and is undone, and nothing is recorded, so no repair is needed. Fix the file and deploy again. Statements that cannot run in a transaction (such as `CREATE INDEX CONCURRENTLY`) are the exception: check them by hand. Never edit a migration that was already applied (the checksum no longer matches and the next deploy is refused): add a new `V<n>__name.sql`.
{{#if goose}}- goose (Gin): on PostgreSQL each migration runs in a transaction and is undone, and nothing is recorded in `goose_db_version`, so no repair is needed. Fix the file and deploy again. A statement that cannot run in a transaction (such as `CREATE INDEX CONCURRENTLY`) needs `-- +goose NO TRANSACTION` and is the exception: check it by hand. goose does not compare the content of a migration that was already applied, so never edit one: add a new `<number>_name.sql` (the next number, five digits). Migrations only go forward; there is no `Down`.
{{/if}}
{{#if storageModule}}## Uploaded files

They are on the `files-data` volume of the server, **not in the database dump**. Removing the volume removes every file.

- The daily backup (below) also copies each new file once to `BACKUP_REMOTE`, into `files/`, encrypted with `BACKUP_AGE_RECIPIENT`. **Without `BACKUP_REMOTE` the files are not backed up.** By hand: `bash scripts/backup-files.sh`. The copy needs the `api` container to exist.
- Nothing is removed at the remote, so a file deleted in the app stays there. To erase one for good (a request about personal data, say), find its `key` in the `files` table before it is deleted and remove `files/<key>.age` at the remote yourself.
- `.deploy/files-copied` notes what was copied. If something was lost at the remote, delete it: the next run copies everything again.
- A run that keeps saying `cannot read the file <key>` for the same file has a row without content (restoring an older dump can do that): delete that file in the app, or its row in the `files` table.
- To restore: first the database (see below), then fetch `files/` to your own computer, decrypt it there (`for f in *.age; do age -d -i backup-key.txt -o "${f%.age}" "$f" && rm "$f"; done`), copy the folder to the server and run `bash scripts/restore-files.sh <folder>`. Remove the folder afterwards.

- Limits: `FILES_MAX_BYTES` (one file, 10 MB when empty) and `FILES_QUOTA_BYTES` (one account, 500 MB when empty) in `.env`.
- Leftovers of cut off uploads and failed deletions: `docker compose -f docker-compose.prod.yml exec api {{filesClean}} --dry-run`, then without `--dry-run`.

{{/if}}{{#if authModule}}## Sign-in

The API signs the access tokens with `JWT_SECRET` and does not start without it; `deploy.sh` stops before it changes anything when `.env` lacks it, has fewer than 32 characters or has the development value of `.env.example`.

- Make one per server: `openssl rand -hex 32`, as `JWT_SECRET=<value>` in `.env`.
- Change it by editing `.env` and deploying. Signed-in users stay signed in: the web app renews its access token, which lasts 15 minutes, with a refresh token that does not depend on the secret.
- To sign everyone out, for example after a leak: change the secret and run `docker compose -f docker-compose.prod.yml exec -T db psql -U app -d app -c 'DELETE FROM refresh_tokens'`.
- `AUTH_REGISTRATION=closed` in `.env` refuses new accounts. Anyone can register while it is empty, so close it once the accounts exist if the app is not public.
- With an empty `DOMAIN` the site is plain HTTP: passwords and cookies cross the network unencrypted. Set a domain before real users sign in.
- Sign-in attempts are limited to 10 per 15 minutes for one address and email, counted in the memory of one API process: they are not shared between instances and start again after a restart. The address is the one Caddy writes: keep a proxy that sets `X-Forwarded-For` in front of the API, or the limit can be avoided.

{{/if}}## Backup and restore

- Each deploy dumps the database to `backups/<timestamp>.dump` and checks the dump can be read; the last `BACKUP_KEEP` of these are kept. Run `bash scripts/backup.sh` any time. Only the deploy user can read the dumps. A deploy alone is not a backup plan: set up the daily backup and the copy off the server below.
- Restore **replaces the data**; do it only after confirming with the owner:
  `bash scripts/db-role.sh restore backups/<file>.dump`
  It restores as `app`, in one transaction, and keeps the rights of `app_api` as the dump has them. Do not use a plain `pg_restore`: it gives `app_api` back rights a migration revoked. A dump taken before `app_api` existed gets the usual rights.
- Tables added after the dump was taken are not removed. Drop them first (`DROP TABLE` as `app`, after a `bash scripts/backup.sh`): one that refers to a restored table stops the restore, which then changes nothing, and any other makes the migration that creates it fail on the next deploy.
- On a new server: copy the deploy files ({{#if prodByHand}}see "`prod` by hand"{{/if}}{{#if noProd}}`tar -c docker-compose.prod.yml Caddyfile .env.prod.example scripts | ssh <user>@<host> 'mkdir -p <DEPLOY_PATH> && tar -x -C <DEPLOY_PATH>'`{{/if}}), create `.env`, then `docker compose -f docker-compose.prod.yml up -d --wait db`, restore as above, then deploy (the deploy lets `app_api` log in). Turn the daily backup on again (below).
- Never run `docker compose down -v`, `docker volume rm` or `docker volume prune` on the server: they delete the database.
- Try a restore into a scratch database before you need it, and write the date in `docs/infra.md`. `db-role.sh restore` always replaces the real data, so here use `pg_restore` itself:
  `docker compose -f docker-compose.prod.yml exec -T db createdb -U app scratch`
  `docker compose -f docker-compose.prod.yml exec -T db pg_restore -U app -d scratch --exit-on-error < backups/<file>.dump`
  Then `docker compose -f docker-compose.prod.yml exec -T db dropdb -U app scratch`.

### Daily backup and the copy off the server

Once per server:

1. On **your own computer**, make a key pair: `age-keygen -o backup-key.txt`. It prints the public key (`age1…`). Keep `backup-key.txt` in two places, such as a password manager and an offline disk, and never copy it to the server. **Without it every copy off the server is useless.**
2. On the server: `sudo apt install age` (and `rclone` for S3, R2, B2 and the like, then `rclone config` as the deploy user). In `.env` set `BACKUP_AGE_RECIPIENT=age1…` and `BACKUP_REMOTE`, either `user@host:/srv/backups/app/` (rsync) or `rclone:<remote>:<bucket>/<path>`.
3. As the deploy user: `bash scripts/backup-cron.sh install` (every day at 02:30 server time; `install 23:00` for another time), then `bash scripts/backup.sh daily` to try it at once. `bash scripts/backup-cron.sh status` shows the job and the last run.
4. Prove that you can get the data back: fetch one `.dump.age` file to your computer, run `age -d -i backup-key.txt <file>.dump.age > <file>.dump`, restore it into a scratch database (see above) and write the date in `docs/infra.md`.

- Only the copy off the server is encrypted. With a remote and no `BACKUP_AGE_RECIPIENT` the dump is copied as it is, with a warning. Copies made before you set the key stay unencrypted at the remote: delete them there.
- Daily dumps are `backups/<timestamp>.daily.dump`; the last `BACKUP_KEEP_DAILY` (14) are kept, apart from those of deploys. The disk holds up to `BACKUP_KEEP` + `BACKUP_KEEP_DAILY` dumps.
- `deploy.sh` warns when the last daily backup is more than 26 hours old, or when a server other than `dev` never had one. In weeks without a deploy nothing would tell you: set `BACKUP_PING_URL` to the URL of a check at healthchecks.io or a similar service, which alerts when the call does not come.
- Nothing is ever deleted at the remote. Set a retention (lifecycle) rule there{{#if storageModule}} **for the dumps only, never for `files/`**: a file is copied once, so a rule that expired it would lose it without any warning{{/if}}, and if it can, give the server a key that may only write, so that someone who takes over the server cannot remove the copies. Run `bash scripts/backup.sh daily` after restricting the key: some stores also need rights to look up a file (with rclone and S3, see `no_check_bucket`).
- If you already run `backup.sh` from your own cron job, replace it with this one: dumps of a plain run are counted together with those of deploys.
- To restore from a copy: decrypt it on your computer, copy the `.dump` into `backups/` on the server, then `bash scripts/db-role.sh restore backups/<file>.dump`.

## Variables and secrets (names only)

`POSTGRES_PASSWORD`, `API_DB_PASSWORD`, `DOMAIN`, `SENTRY_DSN`, `BACKUP_KEEP`, `BACKUP_KEEP_DAILY`, `BACKUP_REMOTE`, `BACKUP_AGE_RECIPIENT`, `BACKUP_PING_URL` in `.env` on the server; `SSH_PRIVATE_KEY`, `SSH_KNOWN_HOSTS` as GitHub Environment secrets.

With Sentry, the browser DSN (`NEXT_PUBLIC_SENTRY_DSN` or `VITE_SENTRY_DSN`) is a GitHub **repository** variable: it is built into the web image.
