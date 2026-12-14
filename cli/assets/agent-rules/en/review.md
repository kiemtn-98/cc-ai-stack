# Review before the PR

Do this after implementing a size M/L task, and always for work touching permissions, data or migrations. The author tends to believe the code is right, so review against the requirements, not against your memory of writing it.

## Checklist

Compare the case matrix, the plan and the diff (`git diff <target-branch>...HEAD`):

1. Every case ID has a test. List the ones without.
2. Each test really checks its case: it fails if the behaviour breaks, and does not mock the thing under test or assert nothing.
3. Every changed code path is exercised by some test. List the ones that are not.
4. Regression risk: other callers of the changed code, shared helpers, migrations, permissions, env variables.
5. Nothing outside the plan was changed; no secrets, debug code or leftover fake data.

## Rules

- Verify each finding in the code before acting on it.
- Fix in-scope bugs following `bugfix.md` (reproducing test first).
- Report out-of-scope, security and decision items to the user; do not widen the scope.
- If you reviewed your own work, say clearly in the PR that there was no independent review.
- Report what was fixed, what was rejected and why, and what remains.
