# Changelog

## Unreleased

### Added
- `metrics`: figures about the process from GitHub, for the last 90 days or `--since`/`--until`, as a table (en/vi) or `--json`: merged pull requests by kind with the time from first commit to merge and the review time; tasks by size with their cycle time; bugs, regressions, bugs fixed with a test; incidents and postmortems. It only reads. Task, bug and regression figures need the `size:*`, `bug` and `regression` labels and pull requests that close their issue; what is missing is reported as not enough data.
- `backlog sync` also creates the labels `bug`, `regression`, `prod` and `incident` when it creates issues. `dev-bugfix` proposes them, with `Regressed-by: #<PR>` for a regression.

### Fixed
- The `backlog` skill ran `cc-ai-stack@^0.5`, which never picks up a later version; it now runs the latest.

## 1.1.1

### Fixed
- FastAPI: a client that left while uploading a file was logged as `500` with a traceback and sent to Sentry as `ClientDisconnect`. It is now logged as `499`, without an error. `apps/api` is yours, so `update` does not change it: in an existing project copy the change of `apps/api/src/app/request_log.py`.
- NestJS: the access log wrote the default status of the route (`201` for a `POST`) for a request whose client left before the answer; it now writes `499`. An upload cut off this way is no longer logged as an error or sent to Sentry. `apps/api` is yours, so `update` does not change it: in an existing project copy the change of `apps/api/src/logging/request-log.ts` and `apps/api/src/errors/api-exception.filter.ts`.
- File uploads with Gin or FastAPI: an upload that stopped arriving kept one of the account's 3 places until the connection closed, and three of them made every later upload answer 429. It is now ended after 30 seconds without new data (400 `the upload was cut off`); a slow upload that keeps sending goes on. `apps/api` is yours, so `update` does not change it. In an existing project copy the change of `apps/api/internal/files/routes.go` and `service.go` (Gin), or of `apps/api/src/app/storage/service.py` (FastAPI).

## 1.1.0

Includes the fix prepared as 1.0.1, which was not published.

### Added
- `backend.api: [rest, realtime]` with NestJS, FastAPI, Gin or Spring Boot and React (Next.js or Vite), Vue or Nuxt: the list of items updates by itself when another tab or person adds one. `GET /api/events` (server-sent events) says which list changed and the app reads it again through the REST API; an Expo app of the project updates the same way while it is on screen (**not yet tried on a real device**), and several copies of the API share the changes through PostgreSQL `LISTEN`/`NOTIFY`, sent by a database trigger. Signed-in projects need a sign-in for the stream and allow 5 per account; a stream stays open until its access token expires (up to 15 minutes), also after signing out in another tab, and carries only the name of the list. `LISTEN` does not work through PgBouncer in transaction mode. Tried behind Caddy only in CI, on a simulated server; **not yet behind a load balancer**.
- `data.storage: local-volume` with sign-in builds file uploads for NestJS, FastAPI, Gin or Spring Boot with React (Next.js or Vite), Vue or Nuxt: upload, list, download and delete, private to each account. PNG, JPEG, WebP and PDF checked by their first bytes, 10 MB per file and 500 MB per account by default (`FILES_MAX_BYTES`, `FILES_QUOTA_BYTES`). Files are on the `files-data` volume; `pnpm --filter api files:clean` (the runbook has the command for a server) removes leftovers. On a VPS the daily backup copies each new file once to `BACKUP_REMOTE`, encrypted with `BACKUP_AGE_RECIPIENT`, and `scripts/restore-files.sh` puts them back; without `BACKUP_REMOTE` they are not backed up.
- `add i18n vi`: adds Vietnamese next to English to a scaffolded project (Next.js, React, Vue, Nuxt and the Expo app). Your own keys are copied to `vi.json` in English and listed. Run `pnpm install` afterwards. On Next.js it moves your routes under `app/[locale]/`, rewrites the imports the move breaks and merges your `layout.tsx` into the new one; route groups, parallel routes or a proxy of your own are refused.
- Expo app with more than one language: a button in the header chooses "same as the device", Tiếng Việt or English, and keeps the choice (`@react-native-async-storage/async-storage`). `apps/mobile/src` is yours, so `update` does not add it to an existing app: copy `src/i18n/switcher.tsx`, `src/i18n/choice.ts`, the `useChoice` line of `src/i18n/index.ts`, the `language` texts and the two lines of `src/app/_layout.tsx` from a new project. **Not yet tried on a phone.**
- Projects with `codex` or `cursor` among their agents get a command guard: `scripts/agent-guard/` with `.codex/hooks.json` or `.cursor/hooks.json`. It denies the commands the Claude Code guard denies or asks about (deleting volumes, resetting a database, discarding work, force pushing `main`), because these agents cannot be relied on to ask. `.env` commands are left alone. `update` adds the files to an existing project; your own `hooks.json` is not overwritten. In Codex, approve the hook once with `/hooks`. **Not yet tried with a real Codex or Cursor**; the Cursor format comes from third-party descriptions.
- `detect` reads a Gradle version catalog (`gradle/libs.versions.toml`): the libraries, plugins and bundles that a build file uses count, in the module that uses them.
- Spring: `jacoco:check` now also holds branch coverage to the project's ratio. In an existing project `update` brings the change to `apps/api/pom.xml`; a project whose branch coverage is below its ratio will then fail `test`.

### Fixed
- Expo app on iOS 26 or later: the header and the status bar covered the top of the screen, including the field for a new item and its button. `apps/mobile/src` is yours, so `update` does not change it: in an existing project add `headerTransparent: false` to the `screenOptions` of the `Stack` in `src/app/_layout.tsx`. Found on an iPhone.
- `statusline`: a command of yours that wraps or extends the one the tool writes is no longer taken for the tool's own, so `install` does not replace it without `--force` and `uninstall` leaves it.
- Status line (CLI and `cc` plugin): a reftable repository showed the branch `.invalid`; it now shows no branch.

### Known limits
- Expo Go on iPhone, SDK 58: a deep link that starts a closed app opens `/` instead of the linked screen ([expo#52832](https://github.com/expo/expo/issues/52832)). A build of the app was not tried.

### Not yet run for real
- VPS: a `prod` deploy, a dedicated server, certificates issued by Caddy, and the daily backup with the cron of Ubuntu and a real S3 bucket. `deploy.sh` does not check the certificate (`curl -k`): after setting `DOMAIN`, open `https://<domain>` yourself.
- AWS (`aws-ecs`), EAS builds, and Windows. The Expo app was tried in Expo Go on Android and on iPhone, not as a build.
- Uploads and live updates have only run against simulated servers. Storage on S3 or another bucket is not built.

Operation notes: run `update` in an existing project (on a clean working tree). Uploads and live updates are chosen before `scaffold` and are not added to a project that already exists. A Spring project whose branch coverage is below its ratio now fails `test`. The `cc` plugin is 0.15.1: `claude plugin update cc@cc-ai-stack`.

## 1.0.0

The first stable release. Apart from the fixes below, the code is that of 0.15.0; what changed is the status. A real project went from an empty repository to a deployed `dev` environment, with a rollback and a trial restore on the server, without a change to a skill on the way.

### Fixed
- Expo app with Vietnamese: a plural message took its `one` branch for 0 and 1, but Vietnamese has one form for every count. The data of `@formatjs/intl-pluralrules` is wrong there. `apps/mobile/src` is yours, so `update` does not change it: in an existing project copy the end of `src/i18n/plural.ts` from a new one. Found on an Android phone.
- A browser test of a web app with sign-in (`e2e/auth.spec.ts`) failed now and then: it reloaded the page while the new item was still being saved. It now waits for the item. `apps/web` is yours, so in an existing project add `await expect(page.getByText(title)).toBeVisible();` before that `page.reload()`.

### Not yet run for real
- VPS: a `prod` deploy, a dedicated server, certificates issued by Caddy, and the daily backup with the cron of Ubuntu and a real S3 bucket. `deploy.sh` does not check the certificate (`curl -k`): after setting `DOMAIN`, open `https://<domain>` yourself.
- AWS (`aws-ecs`), EAS builds, the Expo app on iOS, and Windows. On Android the app was tried in Expo Go, not as a build.

CI runs the VPS and AWS scripts against simulated servers.

Operation notes: no action needed when coming from 0.15.0. Coming from 0.14.x, read "Security (action needed)" of 0.15.0 first. The `cc` plugin did not change and stays at 0.15.0.

## 0.15.0

### Fixed
- Nuxt with Spring Boot: `/api/docs` opened a blank page when reached through the web app (`pnpm dev`, or the web container without Caddy in front). `nuxt.config.ts` belongs to the app, so `update` does not change it: in an existing project add to `routeRules` ``'/api/docs': { proxy: { to: `${apiUrl}/api/docs`, fetchOptions: { redirect: 'manual' } } }``.
- `cc` plugin and agent rules: after a bug fix the answer says whether the reproducing test was seen failing before the fix, or that it could not be run.
- Web app of a new project: the border of an input field was hardly visible (1.48:1). It now has 3:1, in light and dark. `theme.css` belongs to the app, so `update` does not change it: in an existing project set `--input` to `oklch(0.63 0 0)` and, for dark, `oklch(1 0 0 / 36%)`.
- `detect` and `adopt` find the database of Java and Go projects without a compose file.
- VPS: database dumps in `backups/` could be read by every user of the server. They are now readable by the deploy user only, also those made before; a tool that reads them as another user needs another way.
- VPS: enough deploys in one day removed the backups of the days before. Daily backups are now counted apart.
- `scaffold` with Nuxt runs its generator up to three times, as the template download from GitHub fails now and then.
- Expo app: an item added while the first list was still loading was saved but not shown.
- The secret scan in the CI of a new project failed: gitleaks took hashes in `.claude-stack/managed.json` for keys. `.gitleaks.toml` now lets them through, and only them. `update` adds the file to an existing project; if you already have one, merge the new one from `.claude-stack/pending/`.
- `detect` and `adopt` recognise self-issued JWT sign-in in Go (`golang-jwt`) and Java (`jjwt`, `java-jwt`, `spring-security-oauth2-jose`) projects

### Added
- VPS: `scripts/backup-cron.sh install` runs a backup every day, kept apart from those of deploys (`BACKUP_KEEP_DAILY`, 14: up to 21 dumps on disk instead of 7). The copy off the server is encrypted with an `age` public key (`BACKUP_AGE_RECIPIENT`), `BACKUP_REMOTE` also takes `rclone:<remote>:<path>`, `deploy.sh` warns when the daily backup stopped, and `BACKUP_PING_URL` reports a finished one. Nothing has to be done for a server to deploy as before; a remote without a key now gives a warning. See "Backup and restore" in the runbook.
- `update.keep` in `project.yaml`: files the project has made its own. `update` and `add` no longer write to them; a new version is announced once and put in `.claude-stack/pending/`. Read it, as it may hold a security fix. A CLI of 0.14.x rejects a manifest with the field.
- `infra.pipelineEnvs` in `project.yaml`: the environments GitHub may deploy, when that is not all of `infra.envs`. With `[dev]`, `deploy.yml` has no `v*` tag, no `prod` choice and no `PROD_DEPLOY`, and the runbook only describes `prod` by hand. Nothing changes for a project that does not set it and has `prod` in `envs`; one without `prod` in `envs` loses the `prod` parts of both files at the next `update` (they could not run). A CLI of 0.14.x rejects a manifest with the field. If `prod` was deployed from GitHub before, delete `PROD_DEPLOY` and the secrets and variables of `prod` there: a run on an older commit uses the workflow of that commit. The `infra` and `dev-deploy` skills and the agent rules know it.
- `cc-ai-stack worktree new|adopt|list|remove`: several sessions work on one repository at once. Each worktree gets one of 9 slots, with its own ports, databases, compose project and local signing key; `remove` deletes its containers and database volumes after asking.
- `cc-ai-stack add slots`: the dev servers (web, Expo, FastAPI) and the browser tests use the ports of the slot. Without a slot they behave as before. Signing in on one slot signs you out of another in the same browser profile, because `localhost` shares cookies between ports.
- `cc` plugin: `dev-workflow` explains when to work in parallel and how to use the worktrees.
- The Expo app has a small set of components (`src/components/ui`) with light and dark colors in `src/theme.ts`, an error screen, a 404 screen, and one way to call the API (`src/lib/api.ts`, with a 15 second limit). The list has a retry button and pull to refresh. Not run on a device. `add auth self-jwt` now needs these files: it refuses a mobile app generated before them.
- Forms of the Expo app use React Hook Form and zod when `frontend.forms` is not `none`, with the schema of the web app; errors show next to the fields, on the sign-in screen too. About 0.9 MB more in the uncompressed Android bundle. New projects and `add mobile expo` only.
- `cc` plugin and agent rules: `ui` covers Expo screens too.
- `auth: self-jwt` (the default of every preset) is now built on every tested backend (NestJS, FastAPI, Spring Boot, Gin) with every web stack and the Expo app, for `vps-compose`, `aws-ecs` or no deploy target: register, sign in, refresh and sign out, Argon2id password hashes, HttpOnly cookies (a Bearer token for the app), a limit on sign-in attempts, sign-in screens and browser tests that sign in. `scaffold` builds it, and `add auth self-jwt` adds it to a project that has the places it plugs into. The API then needs `JWT_SECRET` (at least 32 bytes): on a VPS add it to `.env` before the first deploy; on AWS Terraform generates it, so run `terraform apply` in every environment before the first release with sign-in. AWS was not run on a real account and the Expo screens not on a device.
- `cc` plugin and agent rules: `dev-workflow` adds sign-in with `add auth self-jwt` instead of writing it, `scaffold` and `backlog` know it is built, `dev-test-matrix` has a list of sign-in cases.
- `init` can give the web and mobile apps Vietnamese and English (`i18n` in `project.yaml`): translations, a language switcher, `/en/…` addresses on Next.js and Nuxt, the browser language on Vite. Without a choice the app stays English and gets no new dependency. The Expo app gets the same languages and follows the language of the device; its plurals, dates and numbers were not run on a device. A CLI older than this one does not read a manifest with `i18n`: use `cc-ai-stack@latest`.
- File storage: `data.storage` accepts `local-volume` (the server's disk, offered for `vps-compose`, `coolify` and `dokploy`) and `seaweedfs` (self-hosted, S3 API). `doctor` warns when `local-volume` meets a target without a durable disk, such as `aws-ecs`. Nothing is generated for either: the upload code, volume and file backup are tasks of the project.
- `cc` plugin and agent rules: `ui` takes texts from `src/i18n` and describes how to add a language; `architecture` raises a PRD and a manifest that disagree on languages; `CLAUDE.md` of a project with `i18n` names them.
- `cc` plugin: `discovery` asks about files only when the product has them; `architecture` chooses where they live and records the rules for the code; `infra` and `infra-reviewer` check that they are backed up off the server (`scripts/backup.sh` dumps the database only).

### Changed
- `self-session` is offered as a tier 2 choice: it is not generated.
- `init` no longer offers MinIO, whose repository is archived. A manifest or `adopt` with `minio` stays valid.
- The CI of a new project no longer uploads an artifact when it fails; the page as it was when a browser test failed is printed in the log, so the artifact quota of the account is not used. `update` brings this to an existing project.
- New projects measure coverage on the whole of `src` in the web and mobile apps, not only on the sample screen, and ask `branches` and `functions` as well as lines and statements (at most 80) in NestJS, web and mobile. Existing projects keep their configuration; to adopt it, copy `coverage` of a new `vitest.config.mts`, and `collectCoverageFrom` and `coverageThreshold` of a new `jest.config.js`.

### Security (action needed on existing `vps-compose` projects)
- The API of a deployed project no longer connects to PostgreSQL as `app`, which the image makes a superuser. It connects as `app_api`, which reads and writes rows and nothing else; migrations, backups and restores keep using `app`. The new `scripts/db-role.sh` creates and maintains the account during `deploy.sh` and `rollback.sh`. **Before the next deploy** add `API_DB_PASSWORD` to `.env` on each server (`openssl rand -hex 24`), after `cc-ai-stack update`; without it the deploy stops and changes nothing. Merge `docker-compose.prod.yml`, `scripts/` and `.env.prod.example` together. An API that creates or truncates tables, or refreshes a materialized view, is now refused: move that into a migration.
- Restore with `bash scripts/db-role.sh restore backups/<file>.dump`. A plain `pg_restore` gives `app_api` back rights a migration revoked.

### Security (action needed on existing `aws-ecs` projects)
- The API no longer connects to RDS as the master user `app`. It connects as `app_api`, which reads and writes rows and nothing else; Terraform generates its password into a new secret, and each deploy runs a one-off `db-role` task before and after the migrations. After `update`, merge `infra/terraform/modules` and `scripts/` together, then `terraform apply` each environment: until then `aws-deploy.sh` stops before changing anything. Do not apply the new module with the old scripts. To rotate the new password later, also pass `api_db_password_version` in `envs/<env>/main.tf`, which `update` does not write (see "Database accounts" in the runbook). Not yet tried on a real AWS account.
- A project whose API creates, alters or truncates tables, or refreshes materialized views, has to move that into a migration.

Operation notes: apart from the `API_DB_PASSWORD` above, no action needed. `update` reports a conflict in `ci.yml` when the project changed or removed the upload step. A CLI of 0.14.x rejects `local-volume` and `seaweedfs`; use the version that comes with this release.

### Changed (new projects)

- New code has empty places where sign-in plugs in later: `src/auth` in the API of NestJS and in the web and mobile apps, `auth_setup.py` (FastAPI), `internal/app/auth.go` (Gin) and `e2e/fixtures.ts`, which the browser tests now import from. Nothing behaves differently. `prisma.config.ts` reads the whole `prisma` folder, so a model can live in its own file. `update` does not add them to an existing project: these files are yours after `scaffold`.
- The web and mobile apps read every text of their screens from `src/i18n` (`messages/en.json`), so another language can be added without touching a screen. No new dependency, and the text on screen is the same. The 404 page of Nuxt now sets `<html lang>`.
- Security headers: `Content-Security-Policy` (`frame-ancestors 'none'; base-uri 'self'; object-src 'none'`), `X-Content-Type-Options`, `Referrer-Policy`, and `Strict-Transport-Security` over HTTPS only. **`frame-ancestors 'none'` stops any other page from showing yours in a frame**: change it in `Caddyfile` and the config of the web app if you need that. `update` brings the `Caddyfile` and `nginx.conf` to an existing project; the headers of Next.js and Nuxt are for new projects. On AWS the load balancer adds them to `/api` (all but `Referrer-Policy`, which it cannot set): run `terraform apply` after `update`.
- The rules for coding agents say how a new endpoint answers errors, pages a list and logs; the `incident` skill traces a request by its id.
- `GET /api/items` answers one page, `{ "items": [], "nextCursor": null }`, instead of the 50 newest items as a list. `?limit=` (20 by default, 100 at most) and `?cursor=` (the `nextCursor` of the page before) ask for more; anything else answers 400. The web and mobile apps have a "Load more" button. `update` leaves the code of an existing project as it is, so its API keeps answering a list; `add mobile expo` brings an app that reads both.
- The four backends answer every error under `/api` with `{ "statusCode", "message", "error" }`, including 404, 405, 415 and 500. A 500 always says `Internal server error`; the cause is only in the log. Which status a wrong method (404 or 405) or a wrong content type (400 or 415) gets still follows the framework.
- Every request has an id, returned in `X-Request-Id` and written on each log line of the request. An id sent by the caller is kept when it matches `[A-Za-z0-9_-]{1,64}`. Sentry events carry it as the tag `requestId`.
- One log line per request (method, path, status, duration), without the query string, body, cookies or `Authorization`. `/api/health` is logged only when it fails. The containers write JSON lines (`LOG_FORMAT=json` in the Dockerfiles); `pnpm dev` writes readable text.
- A missing or wrong `DATABASE_URL`, `PORT`, `CORS_ORIGINS` or `LOG_FORMAT` stops the API at start-up with the name of the variable, never its value. FastAPI no longer falls back to a `localhost` database when `DATABASE_URL` is missing.
- Not JSON in the container logs: the JVM's one `Picked up JAVA_TOOL_OPTIONS` line, and the output of `prisma migrate deploy` (NestJS).
- `apps/web/e2e/api-contract.spec.ts` checks the error format and the request id on whichever backend the project has.

Operation notes for existing projects: the code under `apps/*/src` is yours, so `update` does not change it and the API keeps its old behaviour. `update` does offer the new Dockerfiles, and they work with the older code: `LOG_FORMAT` is ignored by it, and the NestJS command runs the variable check only when it is there.

### Fixed
- Expo: the pinned template is now `expo-template-default` 58.0.41, so `pnpm --filter mobile run doctor` passes again on a new project (`react-native-worklets` 0.13.3). Operation note: a project generated earlier keeps its own `apps/mobile/package.json`, which `update` does not overwrite; run `npx expo install --fix` in `apps/mobile`.

## 0.14.2

### Changed (action needed on existing projects)
- **`vps-compose`: the server must say which environment it is.** Add `DEPLOY_ENV=dev` (or `staging`, `prod`) to `.env` on every server. `scripts/deploy.sh` refuses to deploy when it is missing or differs from the environment asked for, before anything changes. A project updated without this line stops at its next deployment.
- **`prod` is no longer deployed from GitHub by default** (`vps-compose` and `aws-ecs`). A `v*` tag ends with a warning and a manual `prod` run fails unless the repository variable `PROD_DEPLOY` is `github`. Set it only when a required reviewer protects the `prod` environment.

### Fixed
- Private repositories: the pipeline, the runbook and the skills assumed per-environment secrets and required reviewers, which a private repository has only on some GitHub plans (Free: no environments at all; Pro and Team: no required reviewers). With repository secrets a `prod` run could deploy to the `dev` server, and a `v*` tag could deploy `prod` without any approval. The runbook now lists what each plan offers and how to deploy `prod` by hand; `aws-deploy.sh` and `aws-rollback.sh` also refuse a `NAME_PREFIX` of another environment.
- `cc` plugin: `infra` asks whether the repository is private and which plan it is on before designing the pipeline; `dev-deploy` and the `infra-reviewer` agent check the same. One new eval case.

## 0.14.1

### Fixed
- Status line: the width is counted in terminal columns, not in UTF-16 code units, so a document name in CJK or with emoji no longer pushes the line past the window (CJK and emoji count as two columns, combining marks as none).
- Status line: run by hand in a terminal (no piped input) it prints at once instead of waiting for input that never comes.
- `doctor`: the `statusline` line also counts a status line installed for the project (`statusline install --project`), not only the one in your user settings.
- VPS deploy: `.github/workflows/deploy.yml` now queues the whole run (build and deploy) per environment. Before, only the `deploy` job had a `concurrency` group, so two pushes in a row could deploy the older commit last when its build finished after the newer one. A run that is still waiting is replaced by a newer one; a run that is already deploying is never cancelled. Operation note: existing projects keep their own `deploy.yml` (it is a managed file, so `update` offers the change); the AWS workflow was already safe because build and deploy are one job.
- Sentry with Next.js: the generated project has a test for `global-error.tsx` (render errors are reported once, the visitor sees a fixed message).
- Agents are told not to delete local data on their own: no `docker compose down -v`, `docker volume rm/prune`, `docker system prune --volumes` or database reset unless you agreed to that exact command, and to clean up after tests they remove only the test container. The rule is in `docs/ai-rules/` (workflow, implement, bugfix), in the `dev-workflow`, `dev-implement` and `dev-bugfix` skills and in `AGENTS.md`. Before, only the deploy rules and the Claude Code hook said so, and an agent in Cursor deleted the dev database volume while cleaning up a test database. Operation notes: existing projects get the rule files with `update`; their `AGENTS.md` is yours, so the line is added there only for new projects (and in the block of an adopted project). This is a written rule, not a hook: only Claude Code blocks the command.

## 0.14.0

### Added
- CLI: `statusline install | uninstall | status` puts a status line in Claude Code that shows the newest document in `docs/` with its status, the next step, the suggested model, a `⚠ now <model>` warning when you run another model, and the git branch (no `git` process, no network, about 25 ms). Outside a cc-ai-stack project it shows the model and branch. It is installed for you in `~/.claude/settings.json` (`--project`: `.claude/settings.local.json`). It never replaces a status line you already have unless you pass `--force`; settings are backed up to `~/.claude/cc-ai-stack/backup/` and `uninstall` puts the old one back. `doctor` shows whether it is installed, and `init`/`adopt` print a one-line tip. Operation note: this is a personal setting, so `update` does not touch it; run `statusline install` again after upgrading the CLI to refresh the scripts (`statusline status` tells you when they are older). Windows runs the script with `node` directly.
- `cc` plugin: `next` mentions the status line; two new eval cases.
- `cc` plugin: skills `incident` and `postmortem`. `incident` takes you through a live production problem: severity (SEV1 to SEV3), a read-only survey, one to three ways to limit the damage (rollback, switch a feature off), a confirmation for every production action, no deleting of logs when data may be exposed, and a timeline kept in `docs/incidents/<date>-<slug>.md`. `postmortem` writes a blameless `docs/postmortems/<date>-<slug>.md` (Vietnamese or English template) and, after you approve it, proposes backlog lines, a reproducing test and a checklist entry; it never creates GitHub issues itself. Eight new eval cases.
- Hooks: the session hint and the status line count `docs/incidents/*.md` as open until its status is `Closed` (`Đã đóng`) and `docs/postmortems/*.md` until `Approved`. The status line shows an open incident first, even when another document was edited later.
- CLI: the `docs/runbook.md` template has a section "When something breaks in production" (new projects only; an existing runbook is never changed by `update`, since it is a seed file; `postmortem` suggests the section for existing projects).
- CLI: other coding agents get the core workflow, not only five general rules. `init`, `add agent <id>` and `adopt` write `docs/ai-rules/` (workflow, test-matrix, plan, implement, bugfix, review, deploy, next-step; English or Vietnamese, one copy shared by all agents) plus the file each agent reads: Cursor `.cursor/rules/cc-*.mdc` (workflow always on, the rest chosen by description), Windsurf `.windsurf/rules/cc-*.md`, Copilot `.github/copilot-instructions.md`, Gemini CLI `GEMINI.md` (imports `AGENTS.md`); Codex reads `AGENTS.md`, which now points to the rules. The rule files are tracked: `update` keeps them current and merges your edits. `adopt` never changes a rule file of yours: `cc-*` files are added next to it, and `GEMINI.md` / `.github/copilot-instructions.md` only get a marked block. A project with only Claude Code gets nothing new. Operation notes: projects created earlier receive the new files with the next `update` (their `AGENTS.md` is yours, so the line pointing to `docs/ai-rules/` is only in new projects); the safety hooks still run only in Claude Code; the formats were checked against the vendors' documentation on 2026-12-14 and the instructions were tried by hand on none of the agents yet.

### Changed
- Hooks: the reading of document headers and of the branch moved to `hooks/scripts/lib/project.mjs`, shared by the session hint and the status line. The session hint behaves as before.

## 0.13.1

### Changed
- npm README: lists the backends (NestJS, FastAPI, Spring Boot, Gin) with their language, database access and migration tool, the web apps, the optional parts (Expo, Sentry, VPS or AWS deploy, dependency bot), the presets and the tools each backend needs. The out-of-date status and roadmap are gone.

### Fixed
- Expo: the generated `apps/mobile/jest.config.js` sets `testTimeout: 20000`. The first test of the item screen compiles React Native cold and could exceed Jest's default 5 s on a slow machine, which failed `pnpm test` at random. Existing projects keep their own `jest.config.js`; add the line by hand if you see this.
- `cc` plugin, `dev-project-setup`: the reply now contains the exact profile block written to `CLAUDE.md` and lists the commands it could not run under Unverified. When `CLAUDE.md` already has a project profile, the skill leaves its lines word for word, lists the changes it proposes and asks before editing, instead of rewriting it.

## 0.13.0

### Added
- CLI: Go with Gin is a tested backend (T1). `language: go` with `backend.framework: gin` generates `apps/api` with GORM (pgx) and goose migrations embedded in the binary, `go test` with a coverage threshold from the manifest, gofmt + `go vet` + staticcheck (through `go tool`), an OpenAPI file served at `/api/docs` and compared with the routes by a test, and an alpine image running as a non-root user. New preset `gin-next-pg`.
- Go: `api migrate` applies goose migrations as its own step (compose `migrate` service, ECS task) under an advisory lock; `api serve` never migrates. Each migration runs in a transaction, so a failed one leaves nothing behind. The API shuts down on SIGTERM after finishing running requests.
- Go: the same contract as the other APIs (`/api/health`, `/api/items`, 400 for invalid input with the NestJS body, 404 and 500 in the same format). A test compares the GORM models with the migrated schema, since GORM does not check it; `AutoMigrate` is not used.
- Go with Sentry and with Expo: `sentry-go` (private by default: no headers, cookies, body, query or user) and a small CORS middleware driven by `CORS_ORIGINS`.
- CLI: `doctor` and `scaffold` check for Go (`go version`, 1.27.5 or newer) when the backend is Gin. `go mod tidy` runs after the packs are written.
- CLI: every pinned tool of `versions.json` is a version placeholder (`__GO_VERSION__`, `__ALPINE_VERSION__`, ...) without code per tool.
- CI: `scaffold-e2e` generates `gin-next-pg`, `gin-vite-sentry` and `gin-nuxt-expo-sentry`, deploys `gin-next-pg` to the fake VPS (A5b, with a broken goose migration) and checks the Terraform and the deploy scripts of `gin-vite-aws` (A5c).
- `cc` plugin: `scaffold`, `infra` and `dev-project-setup` know the Go API; three new eval cases.

### Changed
- `docs/runbook-deploy.md` (and the AWS one) explain goose, only in Gin projects: the files of the other stacks do not change.
- CLI: `dependabot.yml` lists `gomod` at `/apps/api` for a Go monorepo.
- `scripts/stacks-check.mjs` skips pins that are not npm packages (`go`, `alpine`, `java`, ...), which npm would report against unrelated packages.

### Operations
- Gin projects need Go 1.27.5 on the machine for `pnpm dev/test/build` (Docker images build with their own); staticcheck is downloaded by `go tool` on first use. `.env` gains no variable.
- Windows: the `pnpm` scripts of the Go API use `sh` and `test`; use WSL or Git Bash.

## 0.12.0

### Added
- CLI: Spring Boot (Java 25, Maven) is a tested backend (T1). `language: java` with `backend.framework: spring-boot` generates `apps/api` with Spring Data JPA / Hibernate, Flyway, JUnit and JaCoCo, springdoc at `/api/docs`, and the same `/api/health` and `/api/items` contract as the NestJS and FastAPI backends (invalid input answers 400 with the same body, a number or boolean title is refused). New preset `spring-next-pg`. It works with every web app, Expo, Sentry (`sentry-spring-boot-4`), `vps-compose` and `aws-ecs`; `add sentry`, `add mobile expo`, `add deploy aws-ecs` and `update` work on it.
- Spring: `DATABASE_URL` keeps its `postgresql://user:password@host:port/db` form; the app turns it into the JDBC settings itself, so compose, Terraform and the deploy scripts are unchanged. Flyway runs only as its own step (`java -jar app.jar --spring.profiles.active=migrate`: the `migrate` service on a VPS, the one-off task on AWS), never when the production app starts; `pnpm dev` migrates on start. A failed migration is rolled back on PostgreSQL and needs no repair.
- CLI: `doctor` and `scaffold` check for a JDK (`javac`, 25 or newer) when the backend is Spring Boot. The Maven wrapper (`mvnw`, scripts only) downloads Maven on first use.
- CLI: on AWS the api task gets 1024 MiB for Spring Boot (512 for the other backends), set as `api_memory` in `terraform.tfvars`; about 4-5 USD a month more for `dev`.
- `cc` plugin: `scaffold`, `infra` and `dev-project-setup` know the Java API; three new eval cases.

### Changed
- `docs/runbook-deploy.md` (and the AWS one) explain Flyway next to Prisma and Alembic. `update` offers the new text; the hash of the file changes for every project.
- CLI: `dependabot.yml` lists each place of a monorepo with its own directory: `npm` at `/`, and `uv` (Python) or `maven` (Java) at `/apps/api`.

### Fixed
- CLI: `--help` lists `deploy aws-ecs` among the modules of `add`.
- CLI: a FastAPI project got a `pip` entry at `/` and no entry for the web apps in `dependabot.yml`.
- CLI: `detect` recognises JUnit through the split starters of Spring Boot 4 (`spring-boot-starter-webmvc-test`).

### Operations
- Spring Boot projects need a JDK 25 on the machine for `pnpm dev/test/build` (Docker images build with their own). `.env` gains no variable. The Docker image of the api is larger than the Node or Python ones (a JRE).
- Windows: `pnpm` scripts of the Java API call `sh ./mvnw`; use WSL or Git Bash.

### Not verified yet
- Spring on AWS: Terraform and the deploy scripts are checked like the other backends (`terraform test`, the fake `aws` CLI), nothing ran on a real account, and the 60 s start-up grace period of the api service has not been tried with a JVM on 0.25 vCPU.

## 0.11.0

The AWS target has not run on a real AWS account yet (see "Not verified yet"); try it in a sandbox first, with `docs/aws-sandbox-checklist.md`.

### Added
- CLI: AWS ECS Fargate with Terraform is a tested target (T1). `infra.target: aws-ecs` with `infra.iac: terraform` generates `infra/terraform` (a `bootstrap` for the state bucket and the GitHub OIDC provider, a `modules/app` with VPC, load balancer, ECS, RDS PostgreSQL, ECR, Secrets Manager and a deploy role per environment, and one `envs/<env>` directory per environment), tests of the module with a mock provider (`terraform test`, no AWS account), a deploy workflow that signs in with OIDC (no access key in GitHub), `scripts/aws-deploy.sh` (database snapshot, migration in a one-off task, services, health check) and `scripts/aws-rollback.sh`, a `terraform.yml` check workflow, and `docs/runbook-deploy.md`. New preset `nest-next-aws`.
- CLI: `cc-ai-stack add deploy aws-ecs` adds it to a project whose `infra.target` is `none` or `auto`. `update` keeps `infra/terraform/modules`, `bootstrap` and `.tflint.hcl` up to date and never touches `infra/terraform/envs`.
- CLI: `doctor` checks for `terraform` (or `tofu`) and `aws` when the target is `aws-ecs`; `detect` recognises an `aws_ecs_service` in `*.tf`.
- `cc` plugin: `infra` and `dev-deploy` know the AWS pipeline (`terraform apply` is a gate of its own; the agent holds no AWS credentials); `infra-reviewer` has an AWS checklist; the guard hook asks before `terraform destroy`, `apply -auto-approve`, `aws rds delete-db-*` and similar; three new eval cases.

### Operations
- **Terraform changes**: a new CLI can change `infra/terraform/modules`. After `update`, run `terraform plan` in each environment and read it before `apply`: a change can replace resources, the database included. `update` prints a reminder.
- First time on AWS: `docs/runbook-deploy.md` lists the order (bootstrap, `terraform apply` per environment, GitHub Environment variables, required reviewers on `prod`). Costs are about 45-55 USD a month for `dev`; `prod` with a NAT gateway costs more.
- Non-dev environments refuse plain HTTP unless `allow_plain_http = true` or a `domain` is set; `prod` has deletion protection, a final snapshot and `prevent_destroy` on the database.

### Not verified yet
- Nothing here has run on a real AWS account: the Terraform is checked with `fmt`, `validate`, `tflint`, `trivy` and `terraform test` on Terraform and OpenTofu, and the deploy scripts against a fake `aws` CLI. In particular the IAM permissions of the deploy role (for example `CreateDBSnapshot` with copied tags) are unproven.

## 0.10.0

Projects that already exist can now take later fixes and new parts.

### Added
- CLI: `cc-ai-stack update` brings the CI, deploy scripts and other infrastructure files of a project up to the CLI version, on its own branch. Your edits are merged; overlapping ones are left as conflict markers (exit code `2`), and a file that cannot be merged gets the new version in `.claude-stack/pending/`. Nothing is committed.
- CLI: `cc-ai-stack add` brings Sentry (`add sentry`), an Expo app (`add mobile expo`), another agent (`add agent <id>`) or a dependency bot (`add dependency-bot <renovate|dependabot>`) into an existing project, keeping your edits. Without a module it lists them. Sentry and Expo need a project built by `scaffold`.
- CLI: `.claude-stack/managed.json` records the CLI version that wrote the files (`generator.version`) for `update` and `add`. Older CLIs ignore it.
- `cc` plugin 0.10.0: `dev-workflow`, `scaffold`, `infra` and `dev-project-setup` use `cc-ai-stack add` instead of writing Sentry, an Expo app or a dependency bot by hand; `next` finds what `update` or `add` left to resolve; two new eval cases.
- Package `create-cc-ai-stack`: `npm create cc-ai-stack@latest my-app` does what `cc-ai-stack init my-app` does.
- Releases run from a manual GitHub Actions workflow (`release.yml`) with npm trusted publishing, provenance and an approval step; see `docs/releasing.md`.

### Operations
- After `update` or `add`, commit `.claude-stack/base/` with the changes if it was created: later updates merge your edits against it.
- After `add`, run `pnpm install` (FastAPI: also `uv lock --directory apps/api`) and set the new variables it lists.
- Projects created by 0.9.0 or earlier can be updated with `npx cc-ai-stack@latest update`, as long as what the tool wrote was committed once.

## 0.9.0

### Added
- CLI 0.9.0: Vue + Vite and Nuxt are tested stacks (T1). New presets `nest-vue-pg` and `nest-nuxt-pg`; `scaffold` generates `apps/web` in Vue with the same screen, API contract, root commands, end-to-end test and `vps-compose` deploy as the React stacks, with NestJS or FastAPI and with or without Expo. Vue + Vite is built to static files served by nginx; Nuxt runs as a Node server. `detect` recognises `nuxt.config.*` and the Sentry Vue and Nuxt packages.
- With `infra.observability: sentry`, the Vue and Nuxt apps report errors too (`VITE_SENTRY_DSN`, `NUXT_PUBLIC_SENTRY_DSN`; the Nuxt server reads `SENTRY_DSN`). Empty keeps it off.
- `cc` plugin 0.9.0: the `scaffold`, `infra` and `dev-project-setup` skills know Vue and Nuxt; two new eval cases.

### Operations
- Nuxt fixes `API_URL` and `NUXT_PUBLIC_SENTRY_DSN` when the image is built; changing either needs a rebuild.

### Not verified yet
- The Sentry setup of the Vue and Nuxt apps has not been tried against a real Sentry account.

## 0.8.1

### Fixed
- CLI 0.8.1: FastAPI projects got `apps/api/src/app/._init__.py` instead of `__init__.py` (since 0.7.0). In a project that already exists, rename that file.

## 0.8.0

### Added
- CLI 0.8.0: Expo (React Native) is a tested stack (T1), next to the web app. New preset `nest-next-expo-pg`; `scaffold` generates `apps/mobile` (Expo Router, jest-expo) calling the same API, covered by the root `pnpm` commands, with `eas.json` and, with GitHub Actions, a `mobile-release.yml` that runs only by hand and never submits to a store. `type: web-mobile` is accepted. `detect` finds Expo projects; `doctor` hints at a missing Android or iOS toolchain.
- With a mobile app, the API accepts the browser origins listed in `CORS_ORIGINS` (empty by default, never in the production compose file), so Expo web can call it in development.
- With `infra.observability: sentry`, the Expo app reports errors too (`EXPO_PUBLIC_SENTRY_DSN`, empty keeps it off). No breadcrumbs, sessions or URL queries are sent, and source maps are not uploaded.
- `cc` plugin 0.8.0: the `scaffold`, `infra`, `dev-deploy` and `dev-project-setup` skills know Expo and gate every mobile release; three new eval cases.

### Not verified yet
- The Expo app has been run on a phone, not on a simulator or emulator, and no build has run on EAS.
- Sentry has not been tried against a real Sentry account, and the native part of the mobile SDK has not been compiled.

## 0.7.0

### Added
- CLI 0.7.0: FastAPI is a tested stack (T1), with Python, SQLAlchemy and pytest. New preset `fastapi-next-pg`; `scaffold` generates `apps/api` (FastAPI, SQLAlchemy 2, Alembic, ruff, mypy, pytest) in the same pnpm + Turborepo monorepo, with the same API contract, root commands, CI and `vps-compose` files as the NestJS stacks. `doctor` checks `uv` for these projects. Its deploy pipeline passes the same fake-VPS run as the NestJS one: deploy, redeploy, rollback and a failing migration.
- With `infra.observability: sentry`, `scaffold` adds Sentry to the API (NestJS or FastAPI) and the web app (Next.js or React + Vite). An empty DSN keeps it off, and by default no bodies, headers, cookies, user data, URL queries or breadcrumbs are sent. Each app carries a test that sends one error to a fake transport. The browser DSN is built into the web image from a GitHub repository variable. Source maps are not uploaded.
- The deploy runbook says what to do when a migration fails (`prisma migrate resolve` for NestJS; Alembic undoes it).
- `scripts/deploy.sh`: a migration that fails is now reported as failing during the migration, with the previous release still running, instead of "after the migration" with advice to roll back.
- `cc` plugin: the `scaffold`, `dev-project-setup` and `infra` skills know the FastAPI stack, with one new eval case each.

### Changed
- `scaffold` now names the tested value next to each unsupported manifest field.

### Fixed
- NestJS projects answered 500 to an item title containing a NUL character, which PostgreSQL cannot store; they now answer 400.
- `scripts/ci-deploy.sh` did not copy `.env.prod.example` to the server, although the first deploy asks you to copy it there.
- The deploy runbook now says to open ports 80/443, to scan the host key with `-p` on a non-default ssh port, and how `DEPLOY_PATH` names the Compose project.
- `cc` plugin: `dev-deploy` also checks repository variables and uses the generated pipeline's environments (`main` to dev, `v*` to prod).

### Not verified yet
- The deploy pipeline has still not run on a real VPS, with real GHCR or with real DNS and TLS; only the fake VPS.
- Sentry has not been tried against a real Sentry account.

## cc plugin 0.6.1

### Fixed
- Hooks failed with exit 127 when `node` was not on the `PATH` of the app that started Claude Code (nvm and similar with an IDE or desktop launcher), which silently left the guard off. A small `sh` launcher now finds Node, or says that the guard did not run.

## 0.6.0

### Added
- CLI 0.6.0: for `infra.target: vps-compose`, `scaffold` now generates a production deploy: `docker-compose.prod.yml` (images from a registry, `restart` policies, healthchecks, one-off `migrate` service, only Caddy publishes ports), `Caddyfile` (automatic TLS, plain HTTP while `DOMAIN` is empty), `scripts/{deploy,backup,rollback,ci-deploy}.sh` (lock, verified `pg_dump` before the migration, health check through the proxy, rollback that never touches the database), a real `.github/workflows/deploy.yml` (build, GHCR, ssh with a checked host key; `main` deploys dev, a `v*` tag deploys prod, prod waits for reviewers) limited to the environments in `infra.envs`, and `docs/runbook-deploy.md` (en/vi). Other targets keep the disabled `deploy.yml` and say that no pipeline is generated. Generated CI scans for secrets with gitleaks; `.env.prod.example` is no longer git-ignored.
- `cc` plugin 0.6.0: the `infra` skill (`docs/infra.md`: environments, topology, secrets by name, pipeline, backup and restore, observability, cost) and the read-only `infra-reviewer` agent; `architecture` keeps only a summary and `kickoff` hands infrastructure to `infra`; `dev-deploy` deploys through the project's own workflow when it has one.
- `cc` plugin hook guard: asks before commands that destroy data - `docker compose down -v` and other volume removal (also against a remote docker host), `prisma migrate reset`, `DROP DATABASE/SCHEMA` and `TRUNCATE` through `psql`, `git reset --hard`, `git clean -f`, `git checkout -- .`, `git restore .`. A `_test` database on localhost is exempt.
- `cc-quality` 0.1.0, a separate optional plugin: `security-audit` (dependencies, secrets, OWASP-style review; report only) and `web-quality` (axe and Lighthouse on a running frontend; report only).
- Evals for every skill (68 cases), checked for structure on every pull request: valid graders, a fixture that builds offline, at least three cases per skill with one that expects the skill to fire and one that expects it to stay silent.
- CI job `deploy` (A5b): a freshly generated project is deployed with its own scripts to a fake VPS (sshd and Docker in a container): wrong host key refused, deploy, redeploy, new tag, rollback with a different image, backups kept and readable, data and `.env` unchanged.

### Changed
- `dev-bugfix` no longer changes application code for a report it cannot reproduce; it states the hypothesis and asks for the data.

### Not verified yet
- The pipeline has not run on a real VPS, with real GHCR or with real DNS and TLS; only the fake VPS in CI.
- Behaviour evals for the 45 new cases: 41 passed on their latest run (91%), one run each, combined over several runs; 4 are still graded as failed. The 23 older cases were not rerun.
- Sentry wiring for `infra.observability: sentry` is not generated yet (`SENTRY_DSN` is passed through and empty disables it).

### Added (earlier, unreleased)
- CLI 0.5.0: `backlog sync` creates labels, milestones and GitHub issues from an approved `docs/backlog.md` (dry run by default, no duplicates on rerun). `cc` plugin: the `backlog` skill; `kickoff`, `onboard`, `dev-workflow` and the transition table use it.
- `init` writes `.github/pull_request_template.md`, issue forms (task, bug) and Dependabot or Renovate config for GitHub projects; `adopt` level 1 adds the templates only when the repository has none; generated `ci.yml` cancels superseded runs.
- `cc` plugin hooks: a guard for catastrophic commands and `.env*` files, auto format of edited files, a session start hint; optional manifest key `ai.hooks.format`.
- CLI 0.4.0: `detect`, `adopt` and `remove` for existing projects.
- `cc` plugin 0.4.0: the `onboard` skill; `kickoff` and `scaffold` leave adopted projects alone.
- `cc` plugin 0.1.0: the `dev-*` skills (translated to English, with Vietnamese trigger phrases), the `independent-reviewer` agent, and the new `next` skill with the shared next-step transition table.
- Plugin marketplace manifest, `scripts/validate.sh` with its self-test, and the `validate` CI workflow.
- Placeholder npm package `cc-ai-stack` 0.0.1; 0.0.2 adds usage documentation and package metadata.
- CLI 0.3.0, fixes from the pilot: a double click no longer creates two items in generated projects; the project profile lists every declared choice and both test runners; `.idea/` is ignored.
- CLI 0.2.0: `scaffold` command with tested stack packs; plugin 0.3.0 with the `scaffold` skill; nightly scaffold end-to-end workflow.
- The GitHub owner is now `kiemtn-98`; every reference, including the marketplace that `init` declares, was updated.
- `cc` plugin 0.2.0: `kickoff`, `discovery` and `architecture` skills and the `architect` agent; the transition table is now checked for commands without a skill.
- CLI `init` (0.1.0): questions in English or Vietnamese, presets `nest-next-pg` and `nest-react-pg`, `--config`, `--yes`, `--force`.
- CLI foundation: `doctor` command, manifest schema (`schemaVersion: 1`), safe file writer with `.claude-stack/managed.json`, and a `cli` CI job.
