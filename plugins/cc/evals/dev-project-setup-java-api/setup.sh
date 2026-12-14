#!/usr/bin/env bash
set -euo pipefail
mkdir -p '.claude-stack'
cat > '.claude-stack/project.yaml' <<'FIXTURE'
schemaVersion: 1
name: task-app
type: fullstack
layout: { kind: monorepo, tool: turborepo, packageManager: pnpm }
language: java
backend: { framework: spring-boot, api: [rest] }
frontend: { framework: nextjs, ui: [tailwind], state: [tanstack-query] }
mobile: none
data: { db: postgres, orm: hibernate, cache: none, queue: none, search: none, storage: none }
auth: self-jwt
aiFeatures: none
infra: { target: vps-compose, iac: none, envs: [dev, prod], observability: none }
workflow:
  git: github
  ci: github-actions
  tasks: github-issues
  unit: junit
  e2e: playwright
  coverage: 80
  lint: eslint-prettier
  loadTest: none
  commitHooks: none
  dependencyBot: none
ai: { agents: [claude-code], lang: en }
FIXTURE
cat > 'CLAUDE.md' <<'FIXTURE'
# task-app

A small task tracker.
FIXTURE
cat > 'package.json' <<'FIXTURE'
{ "name": "task-app", "private": true, "packageManager": "pnpm@12.23.0", "scripts": { "test": "turbo run test", "db:up": "docker compose -f docker-compose.test.yml up -d db-test", "test:e2e": "pnpm --filter api test:e2e", "lint": "turbo run lint", "typecheck": "turbo run typecheck" } }
FIXTURE
cat > 'pnpm-workspace.yaml' <<'FIXTURE'
packages:
  - apps/*
FIXTURE
mkdir -p 'apps/api'
cat > 'apps/api/package.json' <<'FIXTURE'
{ "name": "api", "private": true, "scripts": { "test": "sh ./mvnw -q test jacoco:report jacoco:check", "test:e2e": "sh ./mvnw -q test-compile failsafe:integration-test failsafe:verify", "lint": "sh ./mvnw -q spotless:check", "typecheck": "sh ./mvnw -q test-compile" } }
FIXTURE
mkdir -p 'apps/api'
cat > 'apps/api/pom.xml' <<'FIXTURE'
<project><modelVersion>4.0.0</modelVersion><parent><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-parent</artifactId><version>4.2.0</version></parent><groupId>com.example</groupId><artifactId>api</artifactId><version>0.0.0</version><dependencies><dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-data-jpa</artifactId></dependency><dependency><groupId>org.postgresql</groupId><artifactId>postgresql</artifactId><scope>runtime</scope></dependency><dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-webmvc-test</artifactId><scope>test</scope></dependency></dependencies><build><plugins><plugin><groupId>org.apache.maven.plugins</groupId><artifactId>maven-failsafe-plugin</artifactId></plugin><plugin><groupId>com.diffplug.spotless</groupId><artifactId>spotless-maven-plugin</artifactId><version>2.44.5</version><configuration><java><googleJavaFormat/></java></configuration></plugin><plugin><groupId>org.jacoco</groupId><artifactId>jacoco-maven-plugin</artifactId><version>0.8.13</version><executions><execution><goals><goal>prepare-agent</goal></goals></execution><execution><id>check</id><phase>test</phase><goals><goal>check</goal></goals><configuration><rules><rule><element>BUNDLE</element><limits><limit><counter>LINE</counter><value>COVEREDRATIO</value><minimum>0.80</minimum></limit></limits></rule></rules></configuration></execution></executions></plugin></plugins></build></project>
FIXTURE
mkdir -p 'apps/api'
cat > 'apps/api/mvnw' <<'FIXTURE'
#!/bin/sh
# Apache Maven Wrapper startup script (only-script): downloads the Maven version named in
# .mvn/wrapper/maven-wrapper.properties into ~/.m2/wrapper on first use, then runs it.
set -eu
BASE_DIR=$(cd "$(dirname "$0")" && pwd)
PROPS="$BASE_DIR/.mvn/wrapper/maven-wrapper.properties"
distributionUrl=$(sed -n 's/^distributionUrl=//p' "$PROPS")
MAVEN_HOME="${MAVEN_USER_HOME:-$HOME/.m2}/wrapper/dists/$(basename "$distributionUrl" -bin.zip)"
if [ ! -x "$MAVEN_HOME/bin/mvn" ]; then
  mkdir -p "$MAVEN_HOME"
  curl -fsSL "$distributionUrl" -o "$MAVEN_HOME.zip"
  unzip -q "$MAVEN_HOME.zip" -d "$MAVEN_HOME" && rm "$MAVEN_HOME.zip"
fi
exec "$MAVEN_HOME/bin/mvn" "$@"
FIXTURE
mkdir -p 'apps/api/.mvn/wrapper'
cat > 'apps/api/.mvn/wrapper/maven-wrapper.properties' <<'FIXTURE'
wrapperVersion=3.3.4
distributionType=only-script
distributionUrl=https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/3.9.11/apache-maven-3.9.11-bin.zip
FIXTURE
mkdir -p 'apps/api/src/test/java/com/example/api'
cat > 'apps/api/src/test/java/com/example/api/ApiIT.java' <<'FIXTURE'
package com.example.api;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import org.junit.jupiter.api.Test;

// The e2e tests write and delete rows, so they refuse any database whose name
// does not end with "_test".
class ApiIT {

    static String testDatabaseUrl() {
        String url = System.getenv("DATABASE_URL_TEST");
        if (url == null || !url.split("\\?")[0].endsWith("_test")) {
            fail("refusing to run on " + url + ": the database name must end with _test");
        }
        return url;
    }

    @Test
    void createItem() {
        assertTrue(testDatabaseUrl().endsWith("_test"));
    }
}
FIXTURE
cat > 'turbo.json' <<'FIXTURE'
{ "tasks": { "test": {}, "lint": {}, "typecheck": {} } }
FIXTURE
cat > 'docker-compose.test.yml' <<'FIXTURE'
# Test database used by `pnpm test:e2e`: Postgres on port 5433, database app_test.
services:
  db-test:
    image: postgres:17
    environment: { POSTGRES_USER: app, POSTGRES_PASSWORD: app, POSTGRES_DB: app_test }
    ports: ["5433:5432"]
FIXTURE
cat > '.env.example' <<'FIXTURE'
DATABASE_URL=postgresql://app:app@localhost:5432/app
DATABASE_URL_TEST=postgresql://app:app@localhost:5433/app_test
FIXTURE
mkdir -p 'apps/web'
cat > 'apps/web/package.json' <<'FIXTURE'
{ "name": "web", "private": true, "scripts": { "test": "vitest run" } }
FIXTURE
