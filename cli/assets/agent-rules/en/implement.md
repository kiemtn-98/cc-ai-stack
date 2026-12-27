# Implementing an approved plan

Run this only when the user asked for implementation. Read the plan, the case matrix and the "Project profile" in `CLAUDE.md` first. If you are on the main branch, create a new branch from it.

## Loop

1. Write tests first for the automatable cases. Put the case ID in the test name, e.g. `[TC-07] user cannot view another user's order`. Run them and see them fail for the right reason; a test that passes at once usually checks nothing.
2. Implement in small steps and run the related tests before moving on. A new endpoint follows the existing ones: the same error body, a list answered in pages by cursor with a capped `limit`, the logger of the project, never a secret or a request body in a log.
3. Run typecheck, lint and the tests of the affected part with the project's compact commands. Run everything once before reporting done. Read only the failing output.

## Keep tests honest

- Do not change the assertions of an agreed test, delete it or skip it to get green without asking the user. If the test is wrong, explain why.
- Do not mock the very thing under test.
- Do not conclude from the code merely looking right; run it.

## Stop and report when

- Three fix attempts still fail.
- The plan is wrong or misses a design decision: update the plan instead of deciding silently.
- You need a large dependency, migration or API change outside the plan.
- You find a serious out-of-scope issue (for example a security hole): report at once and do not widen the scope.

## Environment safety

- Use a separate database and port for tests. Never write to a database with real data.
- Use fake data with a recognisable prefix and clean it up.
- A deployed API (`vps-compose` or `aws-ecs`) connects as `app_api`, which only reads and writes rows: schema changes go in a migration, and a migration that names `app_api` checks that the role exists (local and CI have none).
- Never delete a Docker volume or reset a database unless the user agreed to that exact command. To clean up after tests remove only the test container (see `workflow.md`).
- Never print secrets or use real accounts.

## Report

Update the plan, then report: work done; test count and pass rate; status of every case ID (passed / failed / untested); **what is untested**. For size M/L or risky work, do `review.md` before the PR.
