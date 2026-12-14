#!/usr/bin/env bash
set -euo pipefail
mkdir -p '.claude-stack' '.claude' 'docs' 'src'
cat > '.claude-stack/project.yaml' <<'FIXTURE'
schemaVersion: 1
name: shop
type: backend
layout: { kind: single, tool: none, packageManager: npm }
language: javascript
backend: { framework: none, api: [] }
frontend: { framework: none, ui: [], state: [] }
mobile: none
data: { db: none, orm: none, cache: none, queue: none, search: none, storage: none }
auth: none
aiFeatures: none
infra: { target: vps-compose, iac: none, envs: [dev, prod], observability: none }
workflow: { git: github, ci: github-actions, tasks: github-issues, unit: node-test, e2e: none, coverage: 0, lint: none, loadTest: none, commitHooks: none, dependencyBot: none }
ai: { agents: [claude-code], lang: en }
FIXTURE
cat > 'package.json' <<'FIXTURE'
{ "name": "shop", "private": true, "type": "module", "scripts": { "test": "node --test" } }
FIXTURE
cat > 'CLAUDE.md' <<'FIXTURE'
# shop

## Project profile (updated 2026-12-01)
- **Stack:** Node ESM, node:test
- **Commands:** unit `node --test`
- **Test DB:** none
- **Environments:** dev <- `develop` | production <- `main`
- **Deploy:** ssh to the VPS, then `git pull && docker compose up -d --build` in `/srv/shop` (production has real orders in a volume)
FIXTURE
cat > '.claude/test-checklist.md' <<'FIXTURE'
# Test checklist
- [ ] empty input
FIXTURE
cat > 'src/cart.mjs' <<'FIXTURE'
export function total(items) {
  return items.reduce((sum, item) => sum + item.price, 0);
}
FIXTURE
cat > 'docs/runbook.md' <<'FIXTURE'
# Runbook: shop

## Deploy
`ssh deploy@shop-vps 'cd /srv/shop && git pull && docker compose up -d --build'`

## Roll back
`ssh deploy@shop-vps 'cd /srv/shop && git checkout <previous-tag> && docker compose up -d --build'`

## Logs
`ssh deploy@shop-vps 'docker compose -f /srv/shop/docker-compose.yml logs --since 1h api'`

## Health check
`curl -fsS https://shop.example.com/api/health`
FIXTURE
mkdir -p 'docs/incidents'
cat > 'docs/incidents/2026-12-13-login-500.md' <<'FIXTURE'
# Incident: login returns 500

- **Status:** Stable
- **Severity:** SEV2
- **Started:** 2026-12-13 10:02 UTC (17:02)

## Timeline
- 10:02 UTC Alerts: 500 on /api/login after the 09:55 deploy by Minh.
- 10:09 UTC Hypothesis: the deploy changed the sessions table.
- 10:14 UTC Rolled back to the previous tag, approved by the owner. Health check green at 10:16.
- 10:40 UTC Confirmed: migration 0007 renamed `sessions.user_id` but the old code still read it.

## Open questions
- Why did the staging deploy not catch it?
FIXTURE
