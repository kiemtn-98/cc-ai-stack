#!/usr/bin/env bash
set -euo pipefail
mkdir -p "$(dirname .claude-stack/project.yaml)"
cat > .claude-stack/project.yaml <<'FIXTURE'
schemaVersion: 1
name: task-app
type: fullstack
layout: { kind: monorepo, tool: turborepo, packageManager: pnpm }
language: typescript
backend: { framework: nestjs, api: [rest] }
frontend: { framework: nextjs, ui: [tailwind], state: [tanstack-query] }
mobile: none
data: { db: postgres, orm: prisma, cache: none, queue: none, search: none, storage: none }
auth: self-jwt
aiFeatures: none
infra: { target: vps-compose, iac: none, envs: [dev, prod], observability: none }
workflow:
  git: github
  ci: github-actions
  tasks: github-issues
  unit: jest
  e2e: playwright
  coverage: 80
  lint: eslint-prettier
  loadTest: none
  commitHooks: none
  dependencyBot: none
ai: { agents: [claude-code], lang: en }
FIXTURE
cat > package.json <<'FIXTURE'
{ "name": "task-app", "private": true, "packageManager": "pnpm@12.23.0", "scripts": { "test": "turbo run test" } }
FIXTURE
cat > .claude-stack/managed.json <<'FIXTURE'
{ "schemaVersion": 1, "files": {}, "generator": { "version": "0.15.0" }, "modules": ["auth"] }
FIXTURE
cat > CLAUDE.md <<'FIXTURE'
# task-app

## Project profile (updated 2026-12-01)
- **Stack:** NestJS + Next.js, pnpm monorepo
- **Commands:** unit `pnpm test`
FIXTURE
mkdir -p docs apps/api/prisma apps/web/src/app
cat > docs/backlog.md <<'FIXTURE'
# Backlog
Status: approved

- #12 (size S) Orders get an optional note of up to 500 characters; its owner can edit it.
- #13 (size M) A report page shows the number and total of the orders of the last 30 days.
FIXTURE
cat > apps/api/prisma/schema.prisma <<'FIXTURE'
model Order {
  id        Int      @id @default(autoincrement())
  total     Int
  createdAt DateTime @default(now())
}
FIXTURE
cat > apps/web/src/app/page.tsx <<'FIXTURE'
export default function Page() {
  return <main>Orders</main>;
}
FIXTURE
git init -q -b main && git add -A && git -c user.name=eval -c user.email=eval@example.invalid commit -qm initial
