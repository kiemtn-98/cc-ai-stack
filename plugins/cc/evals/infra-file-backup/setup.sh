#!/usr/bin/env bash
set -euo pipefail
mkdir -p "$(dirname .claude-stack/project.yaml)"
cat > .claude-stack/project.yaml <<'FIXTURE'
schemaVersion: 1
name: clinic-files
type: fullstack
layout: { kind: monorepo, tool: turborepo, packageManager: pnpm }
language: typescript
backend: { framework: nestjs, api: [rest] }
frontend: { framework: nextjs, ui: [tailwind], state: [tanstack-query] }
mobile: none
data: { db: postgres, orm: prisma, cache: none, queue: none, search: none, storage: local-volume }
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
mkdir -p "$(dirname docs/prd.md)"
cat > docs/prd.md <<'FIXTURE'
# Product requirements: clinic-files

- **Status:** Approved
- **Updated:** 2026-12-01

## Goals
A small clinic keeps each patient's records in one place instead of in paper folders.

## Users
Five staff members who sign in from a browser.

## Use cases
- UC-01 (must): upload a PDF or a photo to a patient's record.
- UC-02 (must): open and download the files of a record.

## Non-functional requirements
PDF and JPEG, at most 20 MB each, about 30 GB in the first year. Only signed-in staff may see them. Kept for 10 years. Data is backed up daily.

## Out of scope
Teams, sharing, native apps.

## Open questions
None.
FIXTURE
mkdir -p "$(dirname docs/adr/0000-template.md)"
cat > docs/adr/0000-template.md <<'FIXTURE'
# ADR-NNNN: <decision>

- **Status:** Proposed | Approved
- **Date:** YYYY-MM-DD

## Context

## Options considered

## Decision

## Consequences
FIXTURE
mkdir -p docs .github/workflows
cat > docs/architecture.md <<'FIXTURE'
# Architecture: clinic-files

- **Status:** Approved
- **Updated:** 2026-12-02

## Overview
NestJS API and Next.js web in a monorepo, PostgreSQL via Prisma, JWT auth.

## Non-functional requirements
Uploaded files are kept on the server's disk (local-volume). Daily backup of the data. Works on mobile browsers. One small server is enough.
FIXTURE
cat > .github/workflows/deploy.yml <<'FIXTURE'
name: Deploy
on: workflow_dispatch
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - run: echo "PLACEHOLDER-DEPLOY" && exit 1
FIXTURE
