// What a generated project measures for coverage, and what its CI does when a browser test fails.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { writeFiles } from '../../src/fs/writer';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { WEBS } from '../../src/scaffold/stacks';
import { tempDir } from './helpers';

type Options = { preset?: string; web?: string; coverage?: number; i18n?: boolean; mobile?: boolean };

// What the generators leave behind, as far as the packs care.
const fakeGenerate: Generate = async (step, cwd) => {
  if (!step.app) return;
  mkdirSync(join(cwd, step.app), { recursive: true });
  writeFileSync(join(cwd, step.app, 'package.json'), JSON.stringify({ name: 'generated', scripts: {} }));
};

async function scaffoldOf({ preset = 'nest-next-pg', web, coverage, i18n, mobile }: Options = {}) {
  const manifest = loadPreset(preset, { name: 'demo', lang: 'en' });
  if (web) {
    manifest.frontend.framework = web as Manifest['frontend']['framework'];
    manifest.frontend.forms = WEBS[web]!.forms.id as Manifest['frontend']['forms'];
    if (!WEBS[web]!.shadcn) manifest.frontend.ui = ['tailwind'];
  }
  if (coverage !== undefined) manifest.workflow.coverage = coverage;
  if (i18n) manifest.i18n = { locales: ['vi', 'en'], defaultLocale: 'vi' };
  if (mobile) manifest.mobile = 'expo';
  const root = tempDir();
  writeFiles(root, projectFiles(manifest));
  await runScaffold(root, manifest, fakeGenerate);
  return (path: string) => readFileSync(join(root, path), 'utf8');
}

const thresholds = (lines: number, branches: number) =>
  `lines: ${lines}, statements: ${lines}, branches: ${branches}, functions: ${branches}`;

describe('[CA-01] CI of a generated project', () => {
  it.each(['nest-next-pg', 'fastapi-next-pg', 'spring-next-pg', 'gin-next-pg'])('%s uploads no artifact', async (preset) => {
    const read = await scaffoldOf({ preset });
    const ci = read('.github/workflows/ci.yml');
    expect(ci).not.toContain('upload-artifact');
    const steps: { if?: string; run?: string }[] = parseYaml(ci).jobs.test.steps;
    expect(steps.at(-1)).toMatchObject({ if: 'failure()', run: expect.stringContaining('error-context.md') });
  });
});

describe('[CA-02] the step that shows the failed pages', () => {
  const step = async (): Promise<string> => {
    const read = await scaffoldOf();
    return (parseYaml(read('.github/workflows/ci.yml')).jobs.test.steps.at(-1) as { run: string }).run;
  };
  const run = (script: string, cwd: string) => execFileSync('bash', ['-eo', 'pipefail', '-c', script], { cwd, encoding: 'utf8' });

  it.skipIf(process.platform === 'win32')('prints what Playwright wrote', async () => {
    const root = tempDir();
    mkdirSync(join(root, 'apps/web/test-results/a-fails'), { recursive: true });
    writeFileSync(join(root, 'apps/web/test-results/a-fails/error-context.md'), '- heading "Hello"\n');
    expect(run(await step(), root)).toBe('- heading "Hello"\n');
  });

  it.skipIf(process.platform === 'win32')('passes when the job failed before the browser tests', async () => {
    expect(run(await step(), tempDir())).toBe('');
  });
});

describe('coverage thresholds', () => {
  it.each([
    ['[CA-04]', 80, 80],
    ['[CA-05]', 90, 80],
    ['[CA-06]', 0, 0],
    ['[CA-06]', 60, 60],
  ])('%s coverage %i asks %i of branches and functions', async (_id, coverage, branches) => {
    const read = await scaffoldOf({ coverage, mobile: true });
    for (const path of ['apps/api/jest.config.js', 'apps/web/vitest.config.mts', 'apps/mobile/jest.config.js']) {
      expect(read(path), path).toContain(thresholds(coverage, branches));
    }
  });
});

describe('[CA-07] what the web and mobile apps measure', () => {
  const coverageOf = async (options: Options) => {
    const config = (await scaffoldOf(options))('apps/web/vitest.config.mts');
    expect(config).not.toMatch(/__[A-Z_]+__/);
    return config.slice(config.indexOf('coverage:'));
  };

  const excluded = (coverage: string): string[] =>
    [...coverage.slice(coverage.indexOf('exclude: ['), coverage.indexOf('],\n      thresholds')).matchAll(/'([^']+)'/g)].map((match) => match[1]!);

  it('Next.js and React measure the whole of src, with and without languages', async () => {
    const plain = await coverageOf({});
    expect(plain).toContain("include: ['src/**/*.{ts,tsx}']");
    expect(excluded(plain)).toEqual([
      'src/components/ui/**', 'src/components/app-shell.tsx', 'src/main.tsx', 'src/app/**/{layout,page,not-found}.tsx',
      'src/instrumentation*.ts', 'src/{observability,server-observability,report-error}.ts', 'src/i18n/{head,start,link,request,routing}.ts',
    ]);
    expect(await coverageOf({ i18n: true })).toBe(plain);
    expect(await coverageOf({ web: 'react-vite' })).toBe(plain);
  });

  it('Vue and Nuxt measure the whole of src', async () => {
    const vue = await coverageOf({ web: 'vue-vite' });
    expect(vue).toContain("include: ['src/**/*.{ts,vue}']");
    expect(excluded(vue)).toEqual([
      'src/components/ui/**', 'src/components/AppShell.vue', 'src/main.ts', 'src/App.vue',
      'src/{observability,server-observability,report-error}.ts', 'src/i18n/{head,start}.ts',
    ]);
    expect(await coverageOf({ web: 'nuxt', i18n: true })).toBe(vue);
  });

  it('Expo measures the whole of src except the routes', async () => {
    const config = (await scaffoldOf({ mobile: true }))('apps/mobile/jest.config.js');
    expect(config).toContain("collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/app/**']");
  });
});
