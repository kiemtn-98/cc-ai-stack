import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPreset } from '../../src/presets';
import { modulesToBuild, planScaffold, type Step } from '../../src/scaffold/plan';
import { generateWith } from '../../src/scaffold/run';
import { tempDir } from './helpers';

// A generator that fails as many times as asked, leaving a partial app behind each time.
const FAKE = `
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const failures = Number(process.argv[2]);
const run = existsSync('runs') ? Number(readFileSync('runs', 'utf8')) + 1 : 1;
writeFileSync('runs', String(run));
if (existsSync('web/partial')) process.exit(9);
mkdirSync('web', { recursive: true });
writeFileSync(run > failures ? 'web/done' : 'web/partial', '');
process.exit(run > failures ? 0 : 1);
`;

let dir: string;

beforeEach(() => {
  dir = tempDir();
  writeFileSync(join(dir, 'fake.cjs'), FAKE);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

const step = (failures: number, retries?: number): Step => ({ app: 'web', command: process.execPath, args: ['fake.cjs', String(failures)], retries });
const runs = () => Number(readFileSync(join(dir, 'runs'), 'utf8'));
const generate = generateWith(1);

describe('generator retry', () => {
  it('[RT-01] runs the Nuxt generator again, from a clean directory, when it fails', async () => {
    await generate(step(2, 2), dir);
    expect(runs()).toBe(3);
    expect(existsSync(join(dir, 'web/done'))).toBe(true);
    expect(console.error).toHaveBeenCalledTimes(2);
  });

  it('[RT-02] gives up after the last attempt', async () => {
    await expect(generate(step(9, 2), dir)).rejects.toThrow();
    expect(runs()).toBe(3);
  });

  it('[RT-03] runs other steps once, and does not delete the app they work in', async () => {
    mkdirSync(join(dir, 'web'));
    writeFileSync(join(dir, 'web/keep'), '');
    await expect(generate(step(1), dir)).rejects.toThrow();
    expect(runs()).toBe(1);
    expect(existsSync(join(dir, 'web/keep'))).toBe(true);
  });

  it('[RT-04] only the Nuxt generator, which downloads its template, is retried', () => {
    for (const [preset, retries] of [['nest-nuxt-pg', 2], ['nest-next-pg', undefined]] as const) {
      const manifest = loadPreset(preset, { name: 'demo', lang: 'en' });
      const { steps } = planScaffold(manifest, { built: modulesToBuild(manifest) });
      expect(steps.find((s) => s.app === 'web')!.retries).toBe(retries);
    }
  });
});
