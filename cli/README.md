# cc-ai-stack

**Skills, workflows and sub-agents for running software projects with AI coding agents**, primarily
[Claude Code](https://claude.com/claude-code). It guides each task through analysis, planning, tests,
implementation, review and deployment, with human approval at the decisions that matter.

> **Status: 1.0.** Not yet run for real: a `prod` deploy to a dedicated VPS with certificates from Caddy, AWS, EAS builds, the Expo app as a build (tried in Expo Go on Android and iPhone), and Windows; CI covers the VPS and AWS scripts with simulated servers. `init` writes the configuration; `scaffold` generates the application code for
> the tested stacks listed below.

## What `scaffold` can generate

You pick one **backend** and one **web app**, and they can be combined freely. Everything lands in a pnpm + Turborepo
monorepo with PostgreSQL, Docker Compose, GitHub Actions and Playwright end-to-end tests.

| Backend (`apps/api`) | Language | Database access | Migrations | Unit tests |
|---|---|---|---|---|
| **NestJS** | TypeScript | Prisma | Prisma Migrate | Jest |
| **FastAPI** | Python | SQLAlchemy | Alembic | pytest |
| **Spring Boot** | Java (Maven) | JPA / Hibernate | Flyway | JUnit |
| **Gin** | Go | GORM (pgx) | goose, embedded in the binary | `go test` |

| Web app (`apps/web`) | Notes |
|---|---|
| **Next.js** | App Router, Tailwind, TanStack Query |
| **React + Vite** | TanStack Query |
| **Vue + Vite** | TanStack Query |
| **Nuxt** | TanStack Query |

Optional parts, on top of any combination:

| Part | What you get |
|---|---|
| **Expo** (React Native) | `apps/mobile`, EAS build workflow; the API enables CORS for it |
| **Vietnamese / English** | Translations and a language switcher in the web app; the Expo app follows the device |
| **Sentry** | Error reporting in the API and the web app, private by default (no headers, bodies or user data); off while `SENTRY_DSN` is empty |
| **Deploy: Docker Compose on a VPS** (default) | Production compose file, Caddy, deploy / backup / rollback scripts, a database account of its own for the API, optional daily encrypted backups, a GitHub Actions deploy workflow, a runbook |
| **Deploy: AWS** | ECS Fargate and Terraform, with a migration task that runs before each update |
| **Dependency bot** | Renovate or Dependabot configuration for the stack |

Every backend gives the same HTTP contract (`/api/health`, `/api/items`, OpenAPI docs at `/api/docs`, `400` for invalid
input), so the web app and the Playwright tests work with any of them. Migrations run as their own step before the
new version starts, never when the app boots in production.

Ready-made presets: `nest-next-pg`, `nest-react-pg`, `nest-vue-pg`, `nest-nuxt-pg`, `fastapi-next-pg`,
`spring-next-pg`, `gin-next-pg`, `nest-next-expo-pg` and `nest-next-aws`. Any other combination is available through
the questions of `init`.

**Tools each backend needs on your machine** (`doctor` checks them): Node.js and pnpm for everything; `uv` for FastAPI;
a JDK 25 for Spring Boot; Go 1.27.5 or newer for Gin. Docker is needed to run the database and the containers.

**Also built:** sign-in (`auth: self-jwt`, the default of every preset) with register, sign in, refresh and sign out, on
every backend, web app and Expo; Vietnamese and English when you ask for both.

**Optional:** file uploads (`data.storage: local-volume` with sign-in: images and PDF, private to each account, on a volume
of the server) and live updates (`backend.api: [rest, realtime]`: the list updates by itself through server-sent events).
Choose them in `init`, before `scaffold`.

**Not generated yet:** other kinds of sign-in, databases other than PostgreSQL, file storage on S3 and other buckets, and other frameworks. You
can still choose them in `init`; `scaffold` names what it has no tested pack for, and points you to `/cc:scaffold` in
Claude Code.

## Set up a project

Requires Node.js 20.12 or later and Git.

```bash
npx cc-ai-stack@latest init my-app                              # answer questions
npx cc-ai-stack@latest init my-app --preset nest-next-pg --yes  # no questions
cd my-app && npx cc-ai-stack@latest scaffold                    # generate the code (--dry-run to preview)
npx cc-ai-stack@latest doctor                                   # check the tools you need
```

`npm create cc-ai-stack@latest my-app` does the same as `init`; options go after `--`.

| Option | Effect |
|---|---|
| `--preset <name>` | `nest-next-pg`, `nest-react-pg`, `nest-nuxt-pg`, `nest-vue-pg`, `fastapi-next-pg`, `spring-next-pg`, `gin-next-pg` or `nest-next-expo-pg` (adds `apps/mobile`) |
| `--config <file>` | Use an existing `project.yaml` |
| `--yes` | Do not ask anything |
| `--force` | Add missing files to a non-empty directory; nothing is overwritten |
| `--lang <en\|vi>` | Language of the questions and documents (default: from the locale) |

`init` creates `.claude-stack/project.yaml`, `CLAUDE.md` (plus, for other agents, `AGENTS.md`, `docs/ai-rules/` and the small file each agent reads),
`.claude/`, `docs/` templates, `.gitignore`, `.editorconfig` and a first commit.

`scaffold` needs Node.js 22.22.3+, 24.15+ or 26+, and network access.

## Add it to an existing project

Requires a git repository with a clean working tree.

```bash
npx cc-ai-stack@latest detect               # show the detected stack, write nothing
npx cc-ai-stack@latest adopt --dry-run      # preview the changes
npx cc-ai-stack@latest adopt                # commit them on chore/adopt-cc-ai-stack, nothing is pushed
npx cc-ai-stack@latest remove               # undo; anything you edited is kept unless you confirm
```

| Option | Effect |
|---|---|
| `--level <0\|1\|2>` | 0: rules block and plugin; 1 (default): also manifest and document templates; 2: also onboarding |
| `--yes` | Do not ask; unsure choices are left as `auto` |
| `--no-branch` | Write on the current branch without committing |

Your files are only extended with a marked block or new JSON entries, never overwritten.

## Keep it up to date, or add a part later

```bash
npx cc-ai-stack@latest update --dry-run     # newer versions of the files this tool manages
npx cc-ai-stack@latest add                  # list the modules
npx cc-ai-stack@latest add auth self-jwt    # or: add sentry | add mobile expo | add agent codex | add dependency-bot renovate | add deploy aws-ecs | add i18n vi
npx cc-ai-stack@latest add slots            # then: worktree new <name>, one git worktree per session with its own ports and databases
```

Optional status line for Claude Code: `npx cc-ai-stack@latest statusline install` shows the current document, the next step and the suggested model
(`statusline status` shows whether it is installed, `statusline uninstall` restores your old one). It is a personal setting, so run `install` again after upgrading.

Both need a clean git working tree, work on their own branch, merge your edits and commit nothing. Where your edit
and the new version overlap, conflict markers are left and the exit code is `2`. A file that cannot be merged is left
as it is, and the new version is put in `.claude-stack/pending/` for you to merge. `add auth`, `add sentry` and
`add mobile expo` need a project built by `scaffold`. Add `--yes` to skip the question.

Two optional fields of `.claude-stack/project.yaml` change what is written: `update.keep: [<path>]` lists files you have
made your own (new versions only go to `.claude-stack/pending/`; read them, one may hold a security fix), and
`infra.pipelineEnvs: [dev]` leaves the other environments, such as a `prod` you deploy by hand, out of `deploy.yml`.

## Install the plugin

Requires Claude Code and Git. Inside Claude Code:

```
/plugin marketplace add kiemtn-98/cc-ai-stack
/plugin install cc@cc-ai-stack
```

Or from your terminal:

```bash
claude plugin marketplace add kiemtn-98/cc-ai-stack
claude plugin install cc@cc-ai-stack
```

Projects created by `init` already declare the plugin; Claude Code asks you to trust it on first use.

## Usage

Call a skill by name, or just describe what you want in English or Vietnamese.

| Command | What it does |
|---|---|
| `/cc:kickoff` | Takes a new project from idea to a first working base, resuming where it stopped |
| `/cc:onboard` | Describes an existing project, takes a test baseline and reports gaps, without changing code |
| `/cc:discovery` | Turns an idea into `docs/prd.md` for your approval |
| `/cc:architecture` | Records decisions as ADRs with C4 diagrams |
| `/cc:infra` | Designs environments, secrets, deployment, backup and cost in `docs/infra.md` |
| `/cc:backlog` | Breaks the approved design into tasks and GitHub issues |
| `/cc:scaffold` | Generates the base code and proves it installs, tests and builds |
| `/cc:next` | Reads the project state and tells you what to do next |
| `/cc:dev-project-setup` | Records the project's stack, test commands and environments in `CLAUDE.md` |
| `/cc:dev-workflow` | Sizes a task (S/M/L) and routes it through the right steps |
| `/cc:dev-test-matrix` | Builds a test case matrix and lists unclear requirements for your approval |
| `/cc:dev-implement` | Writes tests first, implements until green, explores in the browser |
| `/cc:dev-review` | Independent read-only review by a sub-agent |
| `/cc:ui` | Builds web and Expo screens with the project's components, every state covered |
| `/cc:incident`, `/cc:postmortem` | Handles a production incident, then writes a blameless postmortem |
| `/cc:dev-bugfix` | Reproduces with a failing test, fixes, records the missed case |
| `/cc:dev-deploy` | Safe deployment with a confirmation gate at every step |
| `/cc:dev-token-efficiency` | Keeps context and cost low in long sessions |

## Examples

### Add a feature

```
/cc:dev-workflow Add "forgot password" by email
```

1. The task is sized and you get a test case matrix plus open questions.
2. You approve, and a plan is saved to `docs/plan-forgot-password.md`.
3. Run `/clear`, switch to the suggested model, then:

```
/cc:dev-implement docs/plan-forgot-password.md
```

4. Check the result before opening a pull request:

```
/cc:dev-review
```

### Fix a bug

```
The save button does nothing on the profile page, please fix it
```

A failing test reproduces the bug first, then the root cause is fixed.

### Pick up where you left off

```
/cc:next
```

```
── Next step ──────────────────────────────────
✔ Done:     Plan approved → docs/plan-forgot-password.md
→ Next:     Implement the plan
  Model:    /model sonnet
  Session:  /clear
  Command:  /cc:dev-implement docs/plan-forgot-password.md
───────────────────────────────────────────────
```

## Links

- [Source code and full documentation](https://github.com/kiemtn-98/cc-ai-stack)
- [Hướng dẫn tiếng Việt](https://github.com/kiemtn-98/cc-ai-stack/blob/main/README.vi.md)
- [Report an issue](https://github.com/kiemtn-98/cc-ai-stack/issues)

## License

MIT
