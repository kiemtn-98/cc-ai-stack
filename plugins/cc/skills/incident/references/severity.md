# Severity and incident log

## Severity

| Level | Meaning | Order of work |
|---|---|---|
| SEV1 | Whole service down, data lost or exposed, money or security at stake | Restore or contain first, find the cause later. Tell the user immediately |
| SEV2 | One main function broken for many users, with no workaround | Limit the damage, then find the cause |
| SEV3 | Small defect with a workaround, few users | Not an incident: use `dev-bugfix` |

When unsure between two levels, take the higher one and say so.

## Log file

`docs/incidents/<YYYY-MM-DD>-<slug>.md`, in the project language (`ai.lang`).

```markdown
# Incident: <short title>

- **Status:** In progress | Stable | Closed      (vi: Đang xử lý | Đã ổn định | Đã đóng)
- **Severity:** SEV1 | SEV2
- **Started:** <UTC time> (<local time>)

## Timeline
- 10:02 UTC (17:02) Alert: 500 on /api/login. Confirmed with curl.
- 10:09 UTC (17:09) Hypothesis: deploy at 09:55 changed the session table. Not confirmed.
- 10:14 UTC (17:14) Proposed rollback to the previous image. User approved. Ran: `<command>` → health check green.

## Open questions
```

Set `Closed` only when the postmortem is approved or the user says no postmortem is needed.
