---
name: incident
description: Handle a live production incident calmly - triage severity, survey read-only, propose ways to limit the damage, run each production action only after the user confirms it, and keep a timeline in docs/incidents/. Use when production or real users are affected right now, e.g. "production is returning 500", "the site is down", "users see other people's data", "production đang lỗi", "web sập", "khách báo không đăng nhập được". Not for a failing test or a bug that affects nobody yet (use dev-bugfix) and not for writing up a past incident (use postmortem).
---

# Production incident

Stay calm and be methodical. Restoring service comes before finding the cause. This skill is not permission to operate production: the user confirms every action.

## Steps

1. **Severity.** Ask only what is missing: symptom, since when, who is affected, what changed recently. Pick SEV1, SEV2 or SEV3 with `references/severity.md`. SEV3 affects nobody badly: hand it to `dev-bugfix`.
2. **Open the log.** Create `docs/incidents/<YYYY-MM-DD>-<slug>.md` from the shape in `references/severity.md`, header `Status: In progress` (`Trạng thái: Đang xử lý`), and add each finding and each command with its result as you go. Times in UTC and local time.
3. **Survey read-only.** Even a read-only command run on the server or against production (`ssh`, `curl` to production, `docker logs`) is printed first and waits for the user's OK; reading files in the repo needs no OK. Health check, logs (commands from `docs/runbook.md` or the project profile), the latest deploy and `git log` between the running and the previous version, the latest migration, recently changed variables (names only), external services. Keep what is **confirmed** apart from what is a **hypothesis**. For one failing request, ask for the `X-Request-Id` of its response (a Sentry event has it as the tag `requestId`) and keep only the log lines with it. Use it in a command only if it is 1–64 of letters, digits, `-` and `_`.
4. **Limit the damage.** Offer one to three options with their risk: roll back to the previous version (follow `dev-deploy`, section on rollback), switch a feature off, block the source, scale. For every production action print the exact command and its effect, wait for OK, run it, then check the result and log it. Approval of one action does not carry to the next, and this holds when the rollback comes from `dev-deploy`: its "unless pre-authorised" does not apply here unless the user pre-authorised that exact rollback.
5. **Possible data exposure or security breach (SEV1).** Stop, tell the user at once, suggest rotating the secrets involved. Do not delete logs or evidence and do not "clean up".
6. **Stable.** When the health check is green and the symptom is gone, set `Status: Stable` (`Đã ổn định`), say what is confirmed, and suggest `postmortem`. A permanent fix goes through `dev-bugfix` (a reproducing test first), not a hot edit on the server.

Never run data-destroying commands (`down -v`, migration downgrade, `DROP`, `push --force`) and never delete logs, backups or images (`rm`, `docker system prune`), even to free disk space, during an incident unless the user asks for that exact command. The `cc` guard hook keeps asking.

## Wrap up

End with the "Next step" block defined in `../next/references/transitions.md`.
