# Writing the plan

Run this only after the user approved the case matrix. Do not change code while planning.

## Where

Save it as `docs/plan-<short-name>.md` (or where the project says), with the status and date at the top. Create `docs/` if needed. When the plan changes, edit that same file.

## Contents

- Goal.
- Current state and cause; mark what is verified and what is assumption.
- Chosen approach, and rejected ones with reasons.
- Steps concrete enough to follow: files, functions, API contracts, case IDs from the matrix.
- Test plan.
- Risks and rollback.
- Open questions.

## Rules

- Survey the code and assess the impact (files, modules, flows, dependencies) before writing.
- The plan must be readable on its own: the implementation step may start from a clean session that has only this file and the matrix.
- Stop after writing and wait for the user to approve. Approving a plan is not asking to implement it; only an explicit request such as "start implementing" is.
- Do not hide uncertainty. If a point is unknown, list it under open questions.
- When the work is finished, update the plan: what was done, number of tests and pass rate, coverage, and operational notes (env variables, config, migrations).
