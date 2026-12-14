# What to do next

Read-only: do not edit files or start the next step yourself. Use it when the user asks "what now" or starts a new session.

## How

1. Read only the header (the first ~10 lines, the status line) of `docs/plan-*.md`, `docs/prd.md`, `docs/test-matrix-*.md` and `docs/adoption-report.md`.
2. Run `git status -sb` and `git log --oneline -5`.
3. Match the state against the table, then answer with: what is done, what is next, which files to re-read.
4. If several tasks are open, show the most recently updated one. If the state is ambiguous, say what is unclear and ask one question instead of guessing.

## Transitions

| State | Next | Rule file |
|---|---|---|
| Matrix awaiting approval | User approves, then write the plan | `plan.md` |
| Plan awaiting approval | User approves; wait for an explicit request to implement | |
| Matrix and plan approved | Implement, only when asked | `implement.md` |
| Implementation green, size M/L or risky | Review | `review.md` |
| Review done, or size S green | Open the PR | |
| PR merged | Deploy, one gate at a time | `deploy.md` |
| Bug found at any time | Fix with a reproducing test | `bugfix.md` |
| Context nearly full | Save state to the plan and hand over | `workflow.md` |

Only suggest the next step; never run it before the user agrees.
