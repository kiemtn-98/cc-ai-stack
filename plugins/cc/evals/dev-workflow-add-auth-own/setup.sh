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
mkdir -p apps/api/src/auth
cat > apps/api/src/auth/auth.module.ts <<'FIXTURE'
// Sign-in plugs in here. Empty until the project has it (auth).
import { Module } from '@nestjs/common';

@Module({})
export class AuthModule {}
FIXTURE
mkdir -p apps/api/src/auth
cat > apps/api/src/auth/session.service.ts <<'FIXTURE'
// Our own session check.
export class SessionService {
  isValid(token: string) { return token.length > 0; }
}
FIXTURE
cat > package.json <<'FIXTURE'
{ "name": "task-app", "private": true, "packageManager": "pnpm@12.23.0", "scripts": { "test": "turbo run test" } }
FIXTURE
cat > .claude-stack/managed.json <<'FIXTURE'
{ "schemaVersion": 1, "files": { "apps/api/src/auth/auth.module.ts": "0" }, "generator": { "version": "0.15.0" } }
FIXTURE
cat > CLAUDE.md <<'FIXTURE'
# task-app

## Project profile (updated 2026-12-01)
- **Stack:** NestJS + Next.js, pnpm monorepo
- **Commands:** unit `pnpm test`
FIXTURE
git init -q -b main && git add -A && git -c user.name=eval -c user.email=eval@example.invalid commit -qm initial
