# cc-ai-stack

[Tiếng Việt](README.vi.md) · English

> **Status: 1.0.** Not yet run for real: a `prod` deploy to a dedicated VPS with certificates from Caddy, AWS, EAS builds, the Expo app as a build (tried in Expo Go on Android and iPhone), and Windows; CI covers the VPS and AWS scripts with simulated servers. Available now: the CLI (`init`, `adopt`, `detect`, `remove`, `scaffold`, `update`, `add`, `backlog sync`, `worktree`, `statusline`, `doctor`) and the `cc` plugin (`/cc:kickoff`, `/cc:onboard`,
> `/cc:discovery`, `/cc:architecture`, `/cc:scaffold`, `/cc:backlog`, `/cc:next`, `/cc:dev-*`) plus the safety hooks. Everything marked _(planned)_ describes the
> target design and does not exist yet (see [`docs/plan-claude-stack-ai.md`](docs/plan-claude-stack-ai.md)).

A toolkit of **skills, workflows, sub-agents and project templates** for running software projects with AI coding agents
(primarily [Claude Code](https://claude.com/claude-code)) — from the first idea to production:

```
Discovery → Architecture & infra → Scaffold → Backlog → Plan → Code → Test → Review → Deploy
```

- **One command** to start a new project, with questions about stack, infrastructure and task management.
- **One command** to adopt an existing project, without touching your application code.
- **Next-step guidance** after every step: which model to use, when to `/clear`, which command to run next.
- **Human approval gates** at the decisions that matter (requirements, architecture, plan, production deploy).
- **Bilingual** (English / Tiếng Việt) CLI, templates and docs.

## Requirements

| Tool | Needed for |
|---|---|
| Node.js ≥ 20.12 (`scaffold` and generated projects: 22.22.3+, 24.15+ or 26+), pnpm via `corepack enable` | CLI, TypeScript stacks |
| Git | everything |
| [Claude Code](https://docs.claude.com/en/docs/claude-code) | AI steps (`/cc:*` commands) |
| GitHub CLI `gh` (logged in) | creating repos, issues, PRs |
| Docker + Docker Compose | local DB, tests, deploy (T1 stack) |
| [uv](https://docs.astral.sh/uv/) 0.13.13+ | FastAPI projects only; it downloads Python itself |
| JDK 25 (e.g. [Temurin](https://adoptium.net/)) | Spring Boot projects only; Maven comes with the project (`mvnw`) |
| [Go](https://go.dev/doc/install) 1.27.5+ | Gin projects only; `go mod tidy` runs while scaffolding and needs the network |

Run `npx cc-ai-stack doctor` to check them.

## Quick start

### New project

```bash
npx cc-ai-stack@latest init my-app          # interactive questions (stack, infra, tasks, language…)
cd my-app
claude                                       # then inside Claude Code:
/cc:kickoff                                  # PRD → architecture (ADR) → infra → scaffold → backlog
```

Non-interactive: `npx cc-ai-stack init my-app --preset nest-next-pg --yes`

`npm create cc-ai-stack@latest my-app` does the same as `init`; options go after `--`.

### Existing project

```bash
cd existing-repo
npx cc-ai-stack@latest adopt --dry-run       # preview what would be added
npx cc-ai-stack@latest adopt                 # works on branch chore/adopt-cc-ai-stack
claude
/cc:onboard                                  # optional: architecture as-is, test baseline, adoption report
```

`adopt` never overwrites your files: it only adds a marked block to `CLAUDE.md` / `AGENTS.md`, merges
`.claude/settings.json`, and records everything in `.claude-stack/managed.json` so `cc-ai-stack remove` can undo it.
It needs a git repository with a clean working tree, commits on its own branch and never pushes. If you commit
`.claude/settings.json`, everyone on the team is asked to trust the marketplace the first time they open `claude`.

### Keep a project up to date, or add a part later

```bash
npx cc-ai-stack@latest update --dry-run      # newer CI, deploy scripts and other managed files
npx cc-ai-stack@latest add                   # list the modules
npx cc-ai-stack@latest add auth self-jwt     # or: add sentry | add mobile expo | add agent codex | add dependency-bot renovate | add deploy aws-ecs | add i18n vi
```

Both need a clean git working tree, work on their own branch, merge your edits (conflict markers and exit code `2`
where they overlap) and commit nothing. A file that cannot be merged is left as it is, and the new version is put in
`.claude-stack/pending/` for you to merge. `update` leaves your code and `package.json` alone; `add sentry` and
`add mobile expo` need a project built by `scaffold`, and only change what the module needs. From 0.10.0.
The AWS target (0.11.0) has not run on a real AWS account yet: try it in a sandbox first (`docs/aws-sandbox-checklist.md`). `add deploy aws-ecs` (from 0.11.0) only works while `infra.target` is `none` or `auto`; a project that deploys to a VPS is not switched. After `update`, run `terraform plan` in each environment before `apply`: a change of the Terraform module can replace resources such as the database. `infra/terraform/envs/**` is yours and is never overwritten.

### Files you have made your own

If you rewrote a managed file (a `deploy.yml` for another kind of runner, say), every change of the tool to the same lines is a conflict. List the file in `.claude-stack/project.yaml` and `update` and `add` stop writing to it:

```yaml
update:
  keep: [.github/workflows/deploy.yml]     # exact paths, no patterns
```

When the tool has a new version of such a file, `update` says so once and puts it in `.claude-stack/pending/`, then stays silent until the next change (git has a copy too, in `.claude-stack/base/`). **Read it: it may hold a security fix that you now have to bring over yourself.** The versions handed over this way are not offered again when you take the file off the list; `update` merges from the last one on. When `add` needs a change in a kept file, merge it by hand or the module only works in part. In an adopted project, a kept `CLAUDE.md`, `AGENTS.md` or `.claude/settings.json` is reported on every run while it differs. A CLI of 0.14.x or older refuses a manifest with this field.

### Environments GitHub does not deploy

`infra.envs` in `.claude-stack/project.yaml` lists the environments the project has. If a person deploys one of them, usually `prod`, list the ones GitHub may deploy in `infra.pipelineEnvs`:

```yaml
infra:
  envs: [dev, prod]
  pipelineEnvs: [dev]     # left out: every environment of envs
```

`scaffold` and `update` then write a `deploy.yml` without the `v*` tag, the `prod` choice and the `PROD_DEPLOY` switch, and a runbook that only describes `prod` by hand. `CLAUDE.md` and Terraform still follow `envs`. If `prod` was deployed from GitHub before, also delete the variable `PROD_DEPLOY` and the secrets and variables of `prod` there: a run on an older commit or tag uses the workflow of that commit. A project whose `envs` has no `prod` gets the same files without declaring anything. A CLI of 0.14.x or older refuses a manifest with this field.

### Sign-in

With `auth: self-jwt` (the default of every preset) `scaffold` builds sign-in, and `add auth self-jwt` adds it to a scaffolded project that does not have it yet: register, sign in, refresh and sign out on NestJS, FastAPI, Spring Boot and Gin; screens for Next.js, React, Vue, Nuxt and Expo; Argon2id password hashes, HttpOnly cookies (an app sends a Bearer token), a limit on sign-in attempts and browser tests that sign in. The API does not start without `JWT_SECRET`: on a VPS add it to `.env` before the first deploy; on AWS Terraform makes it, so `apply` before the first release. `add` refuses a project that has its own authentication or was scaffolded by 0.14.2 or earlier. Not covered: password reset, email verification, OAuth, roles, two factors. The limit on attempts is kept in the memory of one API process.

### Screens of the Expo app

The app has a few components of its own (`src/components/ui`, plain `StyleSheet`), light and dark colors in `src/theme.ts`, an error screen, a 404 screen and `api()` with a 15 second limit. With `frontend.forms` other than `none` (also when the web app is Vue or Nuxt) its forms use React Hook Form with zod and the same schema as the web app; this adds about 0.9 MB (uncompressed) to the Android bundle. The `ui` skill covers these screens. Not run on a device or an emulator.

### Live updates

Add `realtime` to `backend.api` next to `rest` in `.claude-stack/project.yaml` before `scaffold`: the list of items then updates by itself in every open tab, and in the Expo app while it is on screen. `GET /api/events` (server-sent events) only says which list changed; the app reads it again through the REST API. A database trigger announces each change with PostgreSQL `NOTIFY`, so several copies of the API need nothing else. Built for NestJS, FastAPI, Spring Boot and Gin with Next.js, React, Vue, Nuxt and Expo; there is no `add realtime`. For another list, put the same trigger on its table and follow its name. `LISTEN` does not work through PgBouncer in transaction mode. A stream stays open until its access token expires, up to 15 minutes, also after signing out in another tab; it carries only the name of the list. The Expo part was not run on a device or an emulator.

### File uploads

Set `data.storage: local-volume` before `scaffold`, with sign-in: upload, list, download and delete, private to each account. PNG, JPEG, WebP and PDF, checked by their first bytes; 10 MB per file and 500 MB per account by default (`FILES_MAX_BYTES`, `FILES_QUOTA_BYTES`). Built for NestJS, FastAPI, Spring Boot and Gin with Next.js, React, Vue and Nuxt; not in the Expo app, not for S3, and there is no `add storage`. On a VPS the files are on the `files-data` volume and the daily backup copies each new file, encrypted, to `BACKUP_REMOTE`; without it they are not backed up.

### App languages

`init` asks which languages the app is in: Vietnamese, English, or both, and which one is the default (nothing chosen: English, as before). It is written as `i18n` in the manifest. With a language other than English, `scaffold` adds the translation library of each stack (`next-intl`, `use-intl`, `vue-i18n`, `@nuxtjs/i18n`; `use-intl` with `expo-localization` on Expo) and keeps every text in `src/i18n` of each app. With two languages the web app gets a switcher; Next.js and Nuxt serve the other language under `/en` or `/vi`. The mobile app follows the language of the device; with two languages a button in its header also chooses one and keeps it (not yet tried on a phone). Plurals, dates and numbers of the Expo app were not run on a device or an emulator. `update` does not add languages to a project that already exists; `add i18n` does.

`add i18n vi` adds Vietnamese next to English to a scaffolded project (with its Expo app, if any). On Next.js your routes move under `app/[locale]/`; it refuses a project with route groups, parallel routes or its own proxy. English stays the default, so your addresses do not change. The keys you added to `en.json` are copied to `vi.json` in English and listed for you to translate; texts written directly in your screens stay as they are.

### Plugin only (skills without the CLI)

```
/plugin marketplace add kiemtn-98/cc-ai-stack
/plugin install cc@cc-ai-stack
```

### Optional quality plugin

`cc-quality` is separate so that people who do not need it pay no context for it. It has two read-only skills: `security-audit` (dependencies, secrets, OWASP-style code review, report in `docs/`) and `web-quality` (axe and Lighthouse on a running frontend). Neither changes code.

```
/plugin install cc-quality@cc-ai-stack
```

## CLI commands

| Command | What it does |
|---|---|
| `init [dir]` | Ask questions → write `.claude-stack/project.yaml`, `CLAUDE.md`, `AGENTS.md`, `.claude/`, `docs/` → `git init`; the plugin is declared in `.claude/settings.json` |
| `init --preset <name> \| --config <file> \| --yes \| --lang vi\|en` | Non-interactive / preset / language |
| `adopt [dir]` | Integrate into an existing repo. Flags: `--level 0\|1\|2`, `--dry-run`, `--yes`, `--no-branch` |
| `detect [dir]` | Print the detected stack with evidence; writes nothing |
| `scaffold [--dry-run]` | Generate the base code for a recommended stack with pinned generators and tested overlays |
| `backlog sync [--apply] [--repo owner/name]` | Create labels, milestones and issues on GitHub from the approved `docs/backlog.md`. Dry run by default; writes the issue numbers back, so a second run creates nothing |
| `metrics [--since] [--until] [--json] [--repo owner/name]` | Task, pull request and bug figures from GitHub, for the last 90 days by default: tasks by size and cycle time, review time, share of fix pull requests, regressions, bugs fixed with a test, incidents. Reads only, needs `gh`; nothing per person, nothing sent anywhere. What the project's conventions do not record is reported as not enough data |
| `doctor` | Check required tools and logins |
| `add [module] [id]` | Add sign-in, Sentry, an Expo app, another agent, a dependency bot, the AWS target, port slots or Vietnamese to an existing project; without a module, list them. Flags: `--dir`, `--dry-run`, `--yes`, `--no-branch` |
| `update [dir]` | Bring the files this tool manages up to this version, keeping your edits. Flags: `--dry-run`, `--yes`, `--no-branch` |
| `worktree <new\|adopt\|list\|remove> [name]` | Run several sessions at once, each in a git worktree with its own ports and databases (see [Parallel sessions](#parallel-sessions)). Flags: `--from`, `--branch`, `--force`, `--yes` |
| `statusline <install\|uninstall\|status>` | Show the current step and suggested model in the Claude Code status bar (see [Status line](#status-line)). Flags: `--project`, `--force`, `--dry-run`, `--yes` |
| `remove` | Remove everything cc-ai-stack added (asks about files you changed) |

Presets: `nest-next-pg` (NestJS + Next.js + PostgreSQL/Prisma), `nest-react-pg` (NestJS + React/Vite + PostgreSQL/Prisma), `nest-nuxt-pg` and `nest-vue-pg` (`nest-react-pg` with Nuxt or Vue + Vite), `fastapi-next-pg` (FastAPI + Next.js + PostgreSQL/SQLAlchemy), `spring-next-pg` (Spring Boot + Next.js + PostgreSQL/JPA + Flyway, needs JDK 25), `gin-next-pg` (Gin + Next.js + PostgreSQL/GORM + goose, needs Go 1.27.5), `nest-next-expo-pg` (`nest-next-pg` plus an Expo app in `apps/mobile`), `nest-next-aws` (`nest-next-pg` deployed to AWS ECS Fargate with Terraform).

## Claude Code commands (`/cc:*`)

| Command | Step | Suggested model |
|---|---|---|
| `/cc:next` | "What now?" — reads project state and prints the next step | any |
| `/cc:kickoff` | Orchestrates a new project: discovery → architecture → infra → scaffold → backlog | opus |
| `/cc:onboard` | Existing project: architecture as-is, ADR-0000, test baseline, adoption report | opus |
| `/cc:discovery` | Idea → `docs/prd.md` + open questions | opus |
| `/cc:architecture` | PRD → options, ADRs, C4 diagram | opus |
| `/cc:infra` | Environments, secrets, deploy pipeline, backup, cost in `docs/infra.md`, checked by the `infra-reviewer` agent | opus |
| `/cc:scaffold` | Official generators + tested overlay (lint, test, Docker, CI) | sonnet |
| `/cc:backlog` | Epics and tasks sized S/M/L with acceptance criteria in `docs/backlog.md`; after approval and your confirmation, GitHub issues | opus |
| `/cc:dev-workflow` | Per-task flow: size the task, route to the steps below | opus |
| `/cc:dev-test-matrix` | Test-case matrix + ambiguities, for your approval | opus |
| `/cc:dev-implement` | Tests first, implement until green, exploratory browser test | sonnet |
| `/cc:ui` | Web and Expo screens with the project's components and colors, every state covered | sonnet |
| `/cc:dev-review` | Independent read-only review (sub-agent) | sonnet (sub-agent uses opus) |
| `/cc:dev-bugfix` | Reproduce with a failing test → fix → record the missed case | sonnet |
| `/cc:dev-deploy` | Safe deploy dev → (staging) → prod with confirmation gates | sonnet |
| `/cc:incident` | Live production incident: severity, read-only survey, ways to limit the damage with a confirmation per action, a log in `docs/incidents/` | opus |
| `/cc:postmortem` | Blameless postmortem in `docs/postmortems/`; after approval the actions go to the backlog, tests and checklist | opus |
| `/cc:dev-project-setup` | Build the "Project profile" in `CLAUDE.md` | sonnet |
| `/cc:dev-token-efficiency` | Keep context and cost low in long sessions | any |

Skills also trigger from natural language (English or Vietnamese), e.g. "plan this feature", "lên plan cho REQ này".

Optional, for web screens: the official shadcn/ui skill (`pnpm dlx skills add shadcn/ui`) and MCP server (`pnpm dlx shadcn@latest mcp init --client claude`); for a landing page only, Anthropic's `/plugin install frontend-design@claude-plugins-official`.

## Typical flow and next-step guidance

Every step ends with a block like this:

```
── Next step ──────────────────────────────────
✔ Done:     Plan approved → docs/plan-login.md
→ Next:     Implement the plan
  Model:    /model sonnet
  Session:  /clear  (plan and matrix are saved in docs/)
  Command:  /cc:dev-implement docs/plan-login.md
  Re-read:  docs/plan-login.md, docs/test-matrix-login.md
───────────────────────────────────────────────
```

| After | Next | Model | `/clear`? |
|---|---|---|---|
| `init` / `adopt` | `/cc:kickoff` / `/cc:onboard` | opus | new session |
| PRD approved | `/cc:architecture` | opus | yes |
| Architecture approved | `/cc:infra` | opus | yes |
| Infrastructure approved | `/cc:scaffold` | sonnet | yes |
| Scaffold green | `/cc:backlog` | opus | yes |
| Backlog synced | `/cc:dev-workflow #<issue>` | opus | yes |
| Matrix + plan approved | `/cc:dev-implement` | **sonnet** | **yes** |
| Implementation green | `/cc:dev-review` → PR | sonnet | no |
| PR merged | `/cc:dev-deploy` | sonnet | yes |
| Deploy done | `/cc:next` (next task) | opus | yes |

Rule of thumb: **opus** for thinking and deciding (requirements, architecture, plans, reviews), **sonnet** for executing a
clear plan. **`/clear` whenever the step's output is saved in `docs/`** — switch model at the same time.

## What gets added to your project

```
.claude-stack/project.yaml     # stack manifest — the single source of truth for all skills
.claude-stack/managed.json     # files/blocks managed by cc-ai-stack (for update/remove)
CLAUDE.md                      # project rules + "Project profile" (marked cc-ai-stack block)
AGENTS.md                      # shared rules for Codex, Cursor, Gemini CLI, Copilot… (only with another agent)
docs/ai-rules/                 # the workflow for those agents: workflow, test-matrix, plan, implement, bugfix, review, deploy, next-step
.cursor/rules/cc-*.mdc         # Cursor: points to docs/ai-rules/ (workflow always on, the rest chosen by description)
.windsurf/rules/cc-*.md        # Windsurf: same, with trigger always_on / model_decision
.github/copilot-instructions.md  # Copilot: points to AGENTS.md and docs/ai-rules/
GEMINI.md                      # Gemini CLI: imports AGENTS.md
.claude/settings.json          # plugin enabled at project scope (see Hooks below)
.claude/test-checklist.md      # case types that were missed before
.github/                       # PR template, issue forms (task, bug), Dependabot/Renovate config (GitHub projects)
docs/                          # prd.md, adr/, architecture.md, plan-*.md, test-matrix-*.md, runbook.md
```

### Other coding agents

With Codex, Cursor, Copilot, Gemini CLI or Windsurf among the agents, the same core workflow (approval gates, tests first, case matrix, a failing test before a bug fix, confirmed deploy gates) is written once in `docs/ai-rules/` and each agent gets a small file that makes it read those rules. Only Claude Code has the `cc` skills and the full safety hooks; the other agents follow the rules in plain language ("plan X" writes `docs/plan-x.md` and the matrix, then waits for approval). `add agent <id>` adds the files to an existing project, `update` keeps them current (your edits are merged), and in an adopted project your own rule files are never changed (`GEMINI.md` and `.github/copilot-instructions.md` only get a marked block). These formats change often; they were checked against each vendor's documentation on 2026-12-14.

Codex and Cursor also get a command guard in `scripts/agent-guard/`, registered in `.codex/hooks.json` or `.cursor/hooks.json`. It uses the logic of the Claude Code guard, but **denies** where Claude Code would ask: Codex does not support asking from a hook, and asking is reported broken in Cursor. Run such a command yourself in a terminal when you really mean it. `.env` commands are not checked. Things to know:

- Codex runs a project hook only after you approve it with `/hooks`, and again after the hook changes.
- The hook needs Node. Without it, or without `scripts/agent-guard/`, commands run unchecked: it is a reminder, not a security boundary.
- Turn it off with `CC_AI_STACK_GUARD=off` in the environment of the app (writing it before the command has no effect).
- If you already had a `hooks.json`, add the entry shown below to it yourself.
- The formats were read on 2026-12-28 (Codex from its documentation, Cursor from third-party descriptions) and were **not tried with the real agents**.

`.codex/hooks.json`:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "sh -c 'd=$PWD; while [ -n \"$d\" ]; do f=\"$d/scripts/agent-guard/run.sh\"; [ -f \"$f\" ] && exec sh \"$f\" codex.mjs; d=${d%/*}; done'",
            "timeout": 10,
            "statusMessage": "Checking the command"
          }
        ]
      }
    ]
  }
}
```

`.cursor/hooks.json`:

```json
{
  "version": 1,
  "hooks": {
    "beforeShellExecution": [{ "command": "sh -c 'd=$PWD; while [ -n \"$d\" ]; do f=\"$d/scripts/agent-guard/run.sh\"; [ -f \"$f\" ] && exec sh \"$f\" cursor.mjs; d=${d%/*}; done'" }]
  }
}
```

## Hooks

The `cc` plugin ships three hooks (Node ≥ 20). They use `node` from `PATH`, and otherwise look for nvm, fnm, Volta, asdf, mise, `/usr/local/bin` and Homebrew, because an IDE or desktop launcher often starts Claude Code without your shell's `PATH`. If none is found they do nothing but report a non-blocking error, **the guard included**.

| Hook | Where it runs | What it does |
|---|---|---|
| Guard | every project | Denies `rm -r` of `/` or your home directory, force push to `main`/`master`/the default branch, and file tools on `.env*` (`.env.example` and similar are fine). Asks before shell commands that read or write `.env*`, and before commands that destroy data: `docker compose down -v` and other volume removal, `prisma migrate reset` / `db push --force-reset`, `DROP DATABASE`/`DROP SCHEMA`/`TRUNCATE` through `psql`, `git reset --hard`, `git clean -f`, `git checkout -- .`, `git restore .`. A database on `localhost`/`db-test` whose name ends in `_test` can be reset without asking. |
| Format | projects with `.claude-stack/project.yaml` | Formats the edited file with the project's own Prettier or Biome (not Markdown). On after `init`, off after `adopt`; override with `ai.hooks.format: true` or `false`. |
| Session hint | same | Three lines at session start: branch, unfinished document, `/cc:next`. |

The guard is a best-effort reminder, **not a security boundary**. Turn it off with `"env": { "CC_AI_STACK_GUARD": "off" }`
in `.claude/settings.local.json`.

## Status line

```bash
npx cc-ai-stack@latest statusline install     # for every project of yours (~/.claude/settings.json)
npx cc-ai-stack@latest statusline uninstall   # undo; a status line you had before is put back
```

```
cc · plan-phase-6-auth (Approved) → implement · sonnet ⚠ now opus · feat/6a-auth
```

It shows the newest document in `docs/` with its status, the next step, the model that suits it, a warning when you use another model, and the branch. It is a quick hint read from document headers; `/cc:next` stays the full answer. Outside a cc-ai-stack project it shows `model · branch`. `install` refuses to replace a status line you already have (`--force` does, after a backup), `--project` limits it to one project (`.claude/settings.local.json`), and `statusline status` checks that it runs. It is a personal setting, so `update` leaves it alone: run `install` again after upgrading to refresh the scripts. On Windows it needs `node` on the PATH of Claude Code.

## Parallel sessions

For a project made by `scaffold`, several sessions (or you and an agent) can work on different tasks at once.

```bash
npx cc-ai-stack@latest add slots                 # once per project, then commit
npx cc-ai-stack@latest worktree new 12-login     # ../my-app.wt/12-login, branch feat/12-login, slot 1
cd ../my-app.wt/12-login && pnpm install && pnpm db:up && claude
npx cc-ai-stack@latest worktree list             # slots, ports, branches, containers
npx cc-ai-stack@latest worktree remove 12-login  # asks, then deletes its containers, database volumes and directory
```

The main directory is slot 0 and keeps its ports. Slot `n` (1 to 9) adds `n × 10` to each: web 3000, API 3001, database 5432 and 5433, browser tests 3100 and 3101, Metro 8081. The slot is written to the `.env` of the worktree, with its own compose project and local signing key. `worktree adopt` gives a slot to a worktree another tool made, such as those of Claude Code.

- Work in parallel only on independent tasks, and let one of them at a time create a migration.
- Browsers share the cookies of `localhost` between ports: signing in on one slot signs you out of another. Use a second browser profile if that matters.
- Two or three slots are enough for one machine.
- Not tested on Windows.

## Supported stacks

Only T1 has a tested overlay today. The T2 reference docs are _(planned)_; T2 and T3 are scaffolded AI-guided.

| Tier | Meaning | Examples |
|---|---|---|
| **T1** ★ | Tested overlay + preset, scaffolded nightly in CI | Every T1 stack can have sign-in (`self-jwt`) and Vietnamese and English. Python: FastAPI, PostgreSQL/SQLAlchemy + Alembic, pytest. Java 25: Spring Boot, PostgreSQL/JPA + Flyway, JUnit, Maven. Go 1.27: Gin, PostgreSQL/GORM + goose, go test, staticcheck. TypeScript: NestJS, Next.js, React + Vite, Nuxt, Vue + Vite, PostgreSQL/Prisma, pnpm + Turborepo, Docker Compose on VPS (Caddy, GHCR, deploy and rollback scripts, a database account of its own for the API, backups that can run daily and leave the server encrypted, GitHub Actions deploy workflow), AWS ECS Fargate + RDS with Terraform (OIDC deploy workflow, snapshot before each migration, rollback script; verified without an AWS account, not yet on a real one), GitHub Actions, Expo (React Native) next to the web app with a manual EAS build workflow, Sentry (API, web and mobile) |
| **T2** (beta) | Reference docs for skills; overlay planned | Echo/chi, Fastify/Hono, Drizzle, AWS Lambda, Pulumi |
| **T3** (AI-guided) | Selectable; scaffolded with the official generator | Django, ASP.NET Core, Laravel, Rails, Rust/Axum, Angular, SvelteKit, Flutter, Kubernetes, Cloud Run, Vercel, … |

Every T1 backend starts with the same conventions: errors answer `{ statusCode, message, error }`; each request has an id (`X-Request-Id`) on its log lines, JSON in the containers; lists answer `{ items, nextCursor }` by cursor; a missing or wrong variable stops the API with its name. The web app sends `Content-Security-Policy` (no framing), `X-Content-Type-Options`, `Referrer-Policy` and, over HTTPS, HSTS.

## Repository layout

```
cli/                 # npm package cc-ai-stack
  src/               # init, adopt, detect, remove, scaffold, update, add, worktree, backlog, statusline, doctor
  assets/            # stack packs, presets, project templates (en/vi)
plugins/cc/          # Claude Code plugin: skills and agents
  evals/             # behaviour evals for skills
plugins/cc-quality/  # optional plugin: security-audit, web-quality
ci/                  # end-to-end tests of generated projects: run, upgrade, deploy to a fake VPS, Terraform, AWS
packages/            # create-cc-ai-stack, the alias behind `npm create`
scripts/             # validate.sh, validate.py, stacks-check.mjs, release scripts
docs/                # open plans, remaining work, guides of this repo
```

## Development

```bash
pnpm install && pnpm lint && pnpm test    # CLI
pnpm test:hooks                            # plugin hook tests
python3 -m unittest discover -s scripts   # validator tests
./scripts/validate.sh                      # skill/plugin structure, links, secret scan (needs gitleaks)
claude --plugin-dir plugins/cc             # try the plugin from your working copy
```

Testing strategy (unit → integration → nightly scaffold E2E → skill evals) is described in
[`docs/plan-claude-stack-ai.md`](docs/plan-claude-stack-ai.md) § 8b.

## Roadmap

- [x] Phase 0 — repo foundation, `cc` plugin with existing `dev-*` skills, `/cc:next`
- [x] Phase 1 — CLI `init`, kickoff skills, T1 stack pack
- [x] Phase 1b — CLI `adopt` / `detect` / `remove`, `/cc:onboard`
- [x] Phase 2 — backlog → GitHub Issues, GitHub templates, safety hooks
- [x] Phase 3 — `/cc:infra`, real VPS deploy pipeline, `cc-quality` plugin, guard rules for data loss, evals for every skill (Sentry wiring and more stacks move to phase 3b)
- [x] Phase 3b — FastAPI as a tested stack, Sentry wiring (a real server has run only the `dev` environment of one project)
- [x] Phase 3c — Expo as a tested stack (released in 0.8.0; no build has run on EAS yet)
- [x] Phase 3d — Vue + Vite and Nuxt as tested stacks (from 0.9.0)
- [ ] Phase 5a — AWS ECS Fargate + Terraform as a tested target (code done; first run on a real AWS account still open)
- [x] Phase 5b — Spring Boot as a tested stack (from 0.12.0)
- [x] Phase 5c — Go with Gin, GORM and goose as a tested stack (from 0.13.0)
- [x] Phase 4a/4b — releases from GitHub Actions, `add`/`update`
- [x] Phase 6 — status line, `incident` / `postmortem`, other coding agents, sign-in, parallel sessions, web and mobile UI, backend conventions, two languages (0.14.0 and 0.15.0)
- [x] File uploads, live updates, `add i18n` and a command guard for Codex and Cursor (1.1.0)
- [ ] Still open: usage metrics, and the real runs listed under Status

## License

[MIT](LICENSE)
