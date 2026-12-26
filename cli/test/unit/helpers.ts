import type { Manifest } from '../../src/manifest/schema';
import { modulesToBuild, planScaffold, type Plan } from '../../src/scaffold/plan';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from 'yaml';

export const fixtureText = readFileSync(new URL('../fixtures/project.yaml', import.meta.url), 'utf8');

// Fresh mutable copy of the valid manifest, so each test can break one thing.
export const validManifest = (): Record<string, any> => parse(fixtureText); // eslint-disable-line @typescript-eslint/no-explicit-any

export const tempDir = (): string => mkdtempSync(join(tmpdir(), 'cc-ai-stack-'));

/** The plan as "scaffold" makes it, with the modules it builds for the manifest. */
export const planFor = (manifest: Manifest): Plan => planScaffold(manifest, { built: modulesToBuild(manifest) });
