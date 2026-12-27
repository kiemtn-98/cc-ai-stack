# Development workflow

Use this for any task, feature, change request or bug. Keep effort proportional to risk.

## Before anything

1. Read the "Project profile" section in `CLAUDE.md` (stack, test commands, environments). If it is missing, ask the user before running any test, build or install command.
2. Read `.claude/test-checklist.md` if it exists.
3. Survey the code and assess the impact before proposing anything. Sign-in of a project made by `scaffold` is a module: with `auth: self-jwt`, `none` or `auto` in the manifest, add it with `npx cc-ai-stack@latest add auth self-jwt` (`--dry-run` first) instead of writing it. With another provider, or authentication of its own, do not.

## Local data

The local database holds the user's data too. Never delete a Docker volume (`docker compose down -v`, `docker volume rm`, `docker volume prune`, `docker system prune --volumes`) or reset a database unless the user agreed to that exact command. `--profile` does not limit what `down -v` deletes. To clean up after tests, remove only the test container: `docker compose --profile test rm -sf db-test` (`db-test` is the service of a project made by `scaffold`; in an adopted project use the name in its compose file). Leave any other volume and report it.

## Size the task and say which size you chose

| Size | Signs | Do |
|---|---|---|
| S | Under half a day, one module, clear cause | One test, reread your own diff |
| M | Several files or flows | Short case matrix inside the plan, tests from it |
| L | Several modules, architecture, integration | Every step, separate matrix file, phases, review |

Anything touching permissions, payments, migrations, data deletion, personal data or deploy is at least M and always gets a review (`docs/ai-rules/review.md`).

## Steps

| # | Work | Rule file | User |
|---|---|---|---|
| 1 | Case matrix and ambiguities | `test-matrix.md` | **Approves** |
| 2 | Plan in `docs/` | `plan.md` | **Approves** |
| 3 | Tests first, implement until green | `implement.md` | Asks to implement |
| 4 | Review | `review.md` | Reads report |
| 5 | Open a PR | | Merges |
| 6 | Deploy | `deploy.md` | **Confirms every gate** |
| Any | Fix a bug | `bugfix.md` | |
| Any | A web or Expo screen | `ui.md` | |

Stop at every **Approves** point and wait. Change code only after the user explicitly asks for implementation: approving a plan is not asking to build it.

Hand over through files: the plan and matrix in `docs/` must be readable on their own. Update them as soon as a decision changes. When unsure what to do next, see `next-step.md`.
