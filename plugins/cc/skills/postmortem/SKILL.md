---
name: postmortem
description: Write a blameless postmortem of a past production incident from docs/incidents/ or from the user's account - impact, timeline, root cause with 5 whys, what helped and what did not, follow-up actions with owner and due date - then turn the actions into backlog lines, reproducing tests and checklist entries once approved. Use when the user asks for a postmortem, "incident review", "retro of the outage", "viết postmortem", "tổng kết sự cố", after service is stable. Not while the incident is still burning (use incident).
---

# Blameless postmortem

The goal is to make the next incident of this kind less likely or shorter, not to find someone to blame. Name roles and systems, never people.

## Steps

1. **Gather.** Read `docs/incidents/<date>-<slug>.md` and the related commits and deploys. Without a file, ask the shortest set of questions: when it started and ended, who was affected and how, how it was detected, how it was fixed. Do not invent a timeline.
2. **Write** `docs/postmortems/<YYYY-MM-DD>-<slug>.md` in the project language from `references/template.en.md` or `references/template.vi.md`, header `Status: Draft`. Facts come from the log; mark every guess as a hypothesis.
3. **Root cause.** Ask "why" up to five times until you reach something the team can change (a missing test, a missing alert, an unsafe default). A person's mistake is a symptom: ask what let it through.
4. **Actions.** Each has a type (prevent, detect, recover), an owner role and a due date. Few and concrete beats many and vague.
5. **Approval.** Show the draft and wait. After the user approves it, set `Status: Approved` and set the incident file to `Closed`.
6. **Follow through, only what the user agrees to.** Add each action as a line in `docs/backlog.md` with the label `incident` (see the `backlog` skill; do not create GitHub issues from here). A bug that needs a fix goes to `dev-bugfix` with a reproducing test. Add a general rule for the kind of case that was missed to `.claude/test-checklist.md`. Suggest additions to `docs/runbook.md`.

## Wrap up

End with the "Next step" block defined in `../next/references/transitions.md`.
