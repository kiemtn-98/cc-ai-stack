# Fixing a bug

Every bug shows a kind of failure the process missed. A fix without a test can regress.

## Steps

1. **Reproduce and find the root cause.** Use real evidence and git history; separate what is confirmed from what is guessed.
   No reproduction, no fix: for an intermittent or production-only report with no failing input, a plausible cause is only a hypothesis. Do not change application code; state the hypothesis, say what is unconfirmed and ask for the real data.
2. **Write the reproducing test** and see it fail for the right reason. If it cannot be automated, say so and record the manual check.
3. **Fix the root cause**, not the symptom, with the smallest sufficient diff.
4. **Rerun** the new test, related tests and typecheck. Look for the same bug elsewhere and report it; do not fix outside the scope on your own.
5. **Learn:** ask why the matrix and tests missed this. If it is a recurring kind, add one general line to `.claude/test-checklist.md` (propose it to the user first if the file does not exist), e.g.
   `- A filter based on the shape of a value can catch valid data. Try real data of every kind. (bug YYYY-MM-DD)`

In the final answer say what the user cannot see: the root cause; whether the reproducing test was written before the fix and seen failing (if it could not be run, say so); and the checklist line added or proposed, or why there is none.

## Rules

- Never loosen, delete or skip a test to make it pass.
- Never delete a Docker volume or reset a database unless the user agreed to that exact command. To clean up after tests remove only the test container (see `workflow.md`).
- After three attempts without success, stop, summarise what was tried, known and unknown, and propose a direction.
- For a production bug, report the situation and the recovery options first. No production action without the user's confirmation.
