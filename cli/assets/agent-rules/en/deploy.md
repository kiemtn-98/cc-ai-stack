# Safe deploy

A mistake in production is harder to undo than in any other step. This file is not permission: only the user grants it, and approval at one gate does not carry to the next unless they explicitly combine steps.

## Principles

- Every command that changes a server passes a gate: state the command, its impact and downtime, then wait for OK.
- Never print passwords, secrets or keys. Show only variable names, or whether they are set.
- Never run data-destroying commands on your own: removing volumes, `down -v`, migration downgrade, dropping tables, `push --force`. Present them separately and wait for clear confirmation.
- Do not push straight to the production branch. Follow the project's merge process.
- Anything unexpected means stop and report, not self-repair.

## Steps

1. **Survey (read-only).** Read environments and deploy method in the "Project profile". Compare running and incoming code: migrations, env variables, dependencies. Check whether CI auto-deploys on merge. An environment that `infra.pipelineEnvs` in `.claude-stack/project.yaml` leaves out is deployed by hand (`docs/runbook-deploy.md`), not from GitHub. Write the deploy plan in `docs/` with the gates.
2. **Backup**, as its own gate, right before deploying. Check the backup is readable.
3. **Deploy gate by gate**: usual order is config, code, build, migrate, switch services. For each gate state the command, run, verify, report, then ask for the next.
4. **Check after deploy** on every environment: commit, health, logs, migration, row counts, a smoke test through the real domain.
5. **Clean up and record** in the plan: deployed commit, result per gate, anomalies, leftovers, untested parts.

Deploy the same commit to dev (and staging), then production. A failure stops the promotion.

## Rollback

Prepare it before deploying: which image or commit, which command, which backup, whether the migration is reversible. On failure, report and propose rollback, then wait for confirmation.
