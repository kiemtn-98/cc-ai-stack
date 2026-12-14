# Test case matrix

Many bugs are unclear requirements or cases nobody thought of. Settle the list before coding. The user knows the business better than you, so they approve it.

## How

1. Read the requirement, related code, existing tests and `.claude/test-checklist.md`.
2. Find other places sharing the code to be changed (regression risk).
3. Walk these angles and drop the irrelevant ones; do not pad the list:
   main flow, boundaries (empty, 0, max, one over, unicode), errors (bad input, 4xx/5xx, timeout), permissions (logged out, wrong role, someone else's data), state (repeat, double click, invalid transition), data loss (reload, closing the tab), concurrency, regression, environment differences.

## Output

Size M: inside the plan. Size L: `docs/test-matrix-<short-name>.md`. Write it in the user's language.

```markdown
| ID | Description | Condition | Expected result | Level | Priority |
|---|---|---|---|---|---|
| TC-01 | ... | ... | ... | unit / integration / e2e / manual | P0 / P1 / P2 |
```

Then add: **Ambiguous requirements** (each with your proposal), **Out of scope**, **Cannot be automated** (who checks it and how).

## Rules

- Choose the lowest test level that still catches the bug. Logic: unit. API, permissions, data: integration with a real test database, because mocks hide the very bug you want. E2E only for main flows.
- P0: failure loses or leaks data or breaks the main flow. P1: secondary flow. P2: rare. If the list is too long, keep P0 and P1 and say what was dropped.
- Offer proposals rather than open questions.
- Stop here and wait for the user to approve the matrix. Do not write the plan or any code before that.
