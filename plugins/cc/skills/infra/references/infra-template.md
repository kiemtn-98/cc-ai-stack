# Infrastructure: <project name>

- **Status:** Proposed
- **Updated:** YYYY-MM-DD
- **Target:** <infra.target> · **Environments:** <infra.envs>

## Environments
| Environment | Host | Domain | Trigger | Approver | Data |
|---|---|---|---|---|---|

## Topology
```mermaid
flowchart LR
  user --> proxy --> web
  proxy --> api --> db[(Postgres)]
```
Public ports: <list>.

## Secrets and variables
Names only, never values.
| Name | Where it lives | Who creates it |
|---|---|---|

First-time checklist:
- [ ] ...

## Pipeline
Build, push, deploy dev automatically, prod with approval. Where migrations run.

## Mobile
Only with `mobile: expo`; delete otherwise.

- API address of the `preview` and `production` builds (`apps/mobile/eas.json`), bundle id.
- Release: `mobile-release.yml` by hand; environments `mobile-preview` and `mobile-prod`, both limited to the main branch, `mobile-prod` with required reviewers; `EXPO_TOKEN` as a secret of each environment, never of the repository.
- Done by the user: Expo, Apple Developer and Google Play accounts, first build from their machine (project link, signing credentials), store submission.

## Backup and restore
Frequency, off-server location, restore command, **restore tested?** (yes/no, date).

Files: only when they are kept on the project's own server (`data.storage: local-volume`, `seaweedfs`, `minio`, or an `other` store run there); delete otherwise.

- Frequency, off-server location (copies are not deleted just because the source was), restore command, **restore tested?** (yes/no, date).
- Order: database dump first, files after.
- `scripts/backup.sh` does not back up files: the script or job that does, or "not built yet".

## Observability
Logs, health check, error tracking (`infra.observability`), minimum alerts.

## Cost
Monthly estimate per environment, prices checked on YYYY-MM-DD.

## Risks and open items
