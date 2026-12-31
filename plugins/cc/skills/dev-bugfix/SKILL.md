---
name: dev-bugfix
description: Fix a bug by writing a failing reproducing test, finding the root cause, fixing it, then recording the missed case type in the project's checklist so it does not recur. Use for bug reports, customer errors, failing tests, or bugs found in testing or production, even if the user only says "it's broken", "not working", "bị lỗi", "không hoạt động", "bị tràn", "fix giúp". Not for an outage hurting users right now (use incident first).
---

# Fix a bug

Every bug tells you about a kind of failure the process did not catch. A fix without a test can regress.

## Steps

1. **Reproduce and find the root cause.** Use real data and evidence; read git history to see where it came from. Separate what is confirmed from what is guessed. It may be a regression from an earlier change.
   **No reproduction, no fix:** for an intermittent or production-only report with no failing input, a plausible cause is only a hypothesis. Do not change application code. Show the hypothesis (a test that demonstrates it is fine), say what is unconfirmed and ask for the real data.
2. **Write the reproducing test** and see it fail for the right reason. If it cannot be automated (e.g. pure CSS), say so and record the manual check.
3. **Fix the root cause**, not the symptom, with the smallest sufficient diff.
4. **Rerun** the new test, related tests and typecheck. Check in the real app if behaviour is involved. Look for the same bug elsewhere and report it; do not fix outside scope on your own.
5. **Learn:** answer "why did the matrix and tests miss this?". If it is a recurring kind, add one line to the project's `.claude/test-checklist.md` (propose it to the user first if the file does not exist).

```markdown
- A filter based on the shape of a value can catch valid data. Try real data of every kind. (bug YYYY-MM-DD)
```

Write a general rule, not a story about one fix. Keep the file short and merge duplicates. `dev-test-matrix` reads it for later tasks.

**In the final answer** say what the user cannot see: the root cause; whether the reproducing test was written before the fix and seen failing (if it could not be run, say so); and the checklist line added or proposed, or why there is none.

## Label the issue

When the project keeps its bugs as GitHub issues, propose the labels `cc-ai-stack metrics` reads: `bug`, plus `prod` if it was found in production. If git history shows that an earlier change caused it, also propose `regression` and the line `Regressed-by: #<PR that caused it>` in the issue body; never guess that number. Creating or editing an issue or a label is visible to others: ask first. The pull request of the fix says `Fixes #<issue>`. Without an issue tracker, skip this.

## Local data

Never delete a Docker volume or reset a database unless the user agreed to that exact command. To clean up after tests remove only the test container (see "Local data" in `dev-workflow`).

## When stuck

Three attempts without success: stop, summarise what was tried, known and unknown, and propose. Never loosen a test to pass.

Production bug: report the situation and recovery options first. No production action without confirmation. If users are affected right now (SEV1 or SEV2), use `incident` to contain it first, then come back here for the permanent fix with a reproducing test.

## Wrap up

End with the "Next step" block defined in `../next/references/transitions.md`.
