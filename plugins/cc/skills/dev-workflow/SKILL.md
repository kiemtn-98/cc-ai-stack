---
name: dev-workflow
description: General development flow from receiving a task to deploying it, adapting to each project's stack. Use when the user hands over a task, feature, change request or customer feedback that needs analysis, planning, implementation, testing or a PR, even if they only say "plan this feature", "implement", "lên plan", "làm REQ này", "bắt đầu triển khai". It sizes the task and routes to the matching dev-* skills. Not for plain questions or work that does not change system behaviour.
---

# Development flow

No process removes every bug. The realistic goal: every known case has a repeatable test, and a bug seen once does not come back. Keep effort proportional to risk, because a heavy process for small work gets skipped.

## Step 0: Read the context

1. Read the "Project profile" section (may be titled "Hồ sơ dự án") in the project's `CLAUDE.md`. If missing, use `dev-project-setup` before running any test, build or install command.
2. Read `.claude/test-checklist.md` if present.
3. Survey the code and assess impact before proposing anything.

The user's and project's rules always override this skill. Reply and write documents in the user's / project's language; code, comments, commits and PRs follow the project's rules (default English).

## Local data

The local database holds the user's data too. Never delete a Docker volume (`docker compose down -v`, `docker volume rm`, `docker volume prune`, `docker system prune --volumes`) or reset a database unless the user agreed to that exact command. `--profile` does not limit what `down -v` deletes. To clean up after tests, remove only the test container: `docker compose --profile test rm -sf db-test` (`db-test` is the service of a project made by `scaffold`; in an adopted project use the name in its compose file). Leave any other volume and report it.

## Modules the CLI adds

When `.claude-stack/managed.json` exists and the task is to turn on Sentry, add an Expo app, support another coding agent or add Renovate/Dependabot, do not write it by hand: `npx cc-ai-stack@latest add sentry` | `add mobile expo` | `add agent <id>` | `add dependency-bot <id>` (CLI 0.10.0 or later). Run it with `--dry-run` first (it needs a clean working tree), show the result, and run it with `--yes` only after the user agrees. It keeps their edits, writes on its own branch and commits nothing; exit code 2 means conflicts to resolve, and files it lists under `.claude-stack/pending/` must be merged by hand. Where it refuses because the code was adopted, not scaffolded, or has no tested pack or manifest, continue with the steps below. Where it says a field is already set to something else (another observability tool or bot), stop and tell the user.

Sign-in is one of these modules. When the task is to add login, registration or authentication and the manifest has `auth: self-jwt`, `none` or `auto`, use `npx cc-ai-stack@latest add auth self-jwt` (same steps) instead of writing it: register, sign in, refresh, sign out, the screens and the tests come tested (a CLI newer than 0.14.2). The task is still a risk item: review the result. Do not run it when the manifest names another choice (`clerk`, `keycloak`, `better-auth`, …) or the project already has its own authentication: tell the user in your reply that the ready-made module does not apply and which of the two is the reason, then continue with the steps below, building on what the project has. Do not offer the module as a replacement for its code, however small that code is. The same when the CLI refuses because the places it plugs into are missing.

When the project also uses another coding agent (Codex, Cursor, Copilot, Gemini CLI, Windsurf), the equivalent rules are in `docs/ai-rules/`; after changing the workflow, tell the user to run `cc-ai-stack update` so those copies follow.

## Step 1: Size the task

| Size | Signs | Apply |
|---|---|---|
| **S** | Under half a day, one module, clear cause, no data or permission impact | No matrix or reviewer. One reproducing or logic test, reread the diff yourself |
| **M** | Several files or flows | Short matrix inside the plan (quick user approval), tests from the matrix. Independent review only for a large diff (about 300 changed lines or 8+ files) or a risk item below |
| **L** | Several modules, architecture, external integration | All steps, separate matrix file, phases, independent review |

A task touching **permissions, payments, migrations, data deletion, personal data or deploy** is at least M and always gets an independent review, however small. State the chosen size so the user can adjust it.

## Step 2: Steps

| # | Work | Skill | Suggested model | User |
|---|---|---|---|---|
| 1 | Analyse, case matrix, ambiguities | `dev-test-matrix` | opus | **Approves** |
| 2 | Write the plan, referencing case IDs | (below) | opus | **Approves** |
| 3 | Write tests, implement until green | `dev-implement` | sonnet | Asks to implement |
| 4 | Independent review | `dev-review` | opus (subagent) | Reads report |
| 5 | Exploratory browser test, bugs become tests | `dev-implement` | sonnet | |
| 6 | Open a PR | (below) | sonnet | Merges |
| 7 | Deploy dev, (staging), production, verifying each | `dev-deploy` | sonnet | **Confirms every gate** |
| Any | Fix a bug | `dev-bugfix` | | |

Stop at every **Approves** point. Change code only after the user explicitly asks for implementation: approving a plan is not asking to build it. A skill cannot switch the session's model or run `/clear`; only suggest it.

**Hand over through files.** After approval, the plan and matrix in `docs/` are all that the implementation step needs, so the plan must be readable on its own. Update it as soon as a new decision is made.

A task that adds or changes a web or Expo screen also uses `ui`, in the plan and during implementation.

For long sessions or cost concerns, read `dev-token-efficiency`.

## Task from a backlog issue

When the user passes an issue (`#12`), run `gh issue view 12` and take the goal, acceptance criteria, size and `risk` label from it; they replace the analysis you would otherwise start from, and a `risk` label means size M or larger. Name the branch `feat/12-<slug>`, put `Closes #12` in the PR description, and set that row's `State` to `doing` in `docs/backlog.md` in the same PR. `done` is set by the user after the merge.

## Writing the plan

Save it where the project says, default `docs/plan-<short-name>.md`, with status and date at the top. When the plan changes, edit that same file. Include: goal, current state and cause, chosen approach and rejected ones with reasons, steps concrete enough to follow (files, functions, API contracts, case IDs), test plan, risks and rollback, open questions. Mark what is verified and what is assumption.

## When to use subagents

Use them for a clean context, parallel work or restricted permissions. Each one starts cold and costs extra tokens, so not for size S.

| Good use | Note |
|---|---|
| Independent review | Highest value, see `dev-review` |
| Read-only survey of a large repo | Only the conclusion is needed |
| Generating cases from several angles for size L | Business, security, data, regression |
| Long exploratory browser testing | Keeps logs and snapshots out of the main context |

Think hard before implementing in parallel, even with worktrees: only when parts are truly independent, since worktrees can still share ports, databases, build directories and caches.

## Opening the PR

New branch from the target branch, sensible commits, following the user's commit rules. The description covers: problem, cause, change, what is unchanged, migrations and env variables, test results (real numbers), case IDs covered, **what is not tested**. If the CLI cannot authenticate, push and give the PR link plus description.

## Completion

Update the plan: work done, number of tests and pass rate, coverage, operational notes. Report honestly: a failing test is failing, an untested part is untested.

## Wrap up

End with the "Next step" block defined in `../next/references/transitions.md`.
