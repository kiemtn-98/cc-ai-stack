import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { readAsset } from '../../src/assets-dir';
import { QUESTIONS } from '../../src/catalog/catalog';
import { IDS } from '../../src/catalog/ids';
import { detect } from '../../src/detect/detect';
import { memoryRepo } from '../../src/detect/repo';
import { writeFiles } from '../../src/fs/writer';
import { MANIFEST_PATH, serializeManifest } from '../../src/manifest/io';
import { parseManifest, type Manifest } from '../../src/manifest/schema';
import { loadPreset, PRESETS } from '../../src/presets';
import { choices, defaultValue } from '../../src/questions/engine';
import { projectFiles } from '../../src/render/project';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { WEBS } from '../../src/scaffold/stacks';
import { planFor, tempDir } from './helpers';

type Forms = Manifest['frontend']['forms'];
const LIBRARY: Record<string, Forms> = { nextjs: 'react-hook-form', 'react-vite': 'react-hook-form', 'vue-vite': 'tanstack-form', nuxt: 'tanstack-form' };

const manifestFor = (framework: string, forms: Forms, ui: Manifest['frontend']['ui'] = ['tailwind']) => {
  const manifest = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' });
  manifest.frontend.framework = framework as Manifest['frontend']['framework'];
  manifest.frontend.ui = ui;
  manifest.frontend.forms = forms;
  return manifest;
};

const fakeGenerate: Generate = async (step, cwd) => {
  mkdirSync(join(cwd, step.app), { recursive: true });
  writeFileSync(join(cwd, step.app, 'package.json'), JSON.stringify({ name: 'generated', scripts: {} }));
};

const scaffold = async (manifest: Manifest) => {
  const root = tempDir();
  writeFiles(root, projectFiles(manifest));
  await runScaffold(root, manifest, fakeGenerate);
  const read = (path: string) => readFileSync(join(root, 'apps/web', path), 'utf8');
  return { read, has: (path: string) => existsSync(join(root, 'apps/web', path)), pkg: () => JSON.parse(read('package.json')) };
};

const formFile = (framework: string) => (LIBRARY[framework] === 'react-hook-form' ? 'src/items/item-form.tsx' : 'src/items/ItemForm.vue');

describe('web forms', () => {
  it.each(Object.keys(WEBS))('%s with its form library validates the item form with a schema', async (framework) => {
    const manifest = manifestFor(framework, LIBRARY[framework]!);
    expect(planFor(manifest).later.join()).not.toContain('frontend.forms');
    const { read, pkg } = await scaffold(manifest);
    expect(read(formFile(framework))).toContain('itemSchema');
    expect(read('src/items/schema.ts')).toContain('max(200');
    expect(pkg().dependencies).toHaveProperty('zod');
  });

  it.each(Object.keys(WEBS))('%s without forms keeps the plain form and adds no package', async (framework) => {
    const { read, has, pkg } = await scaffold(manifestFor(framework, 'none'));
    expect(read(formFile(framework))).not.toContain('itemSchema');
    expect(has('src/items/schema.ts')).toBe(false);
    expect(pkg().dependencies).not.toHaveProperty('zod');
  });

  it.each([
    ['nextjs', 'tanstack-form'],
    ['vue-vite', 'react-hook-form'],
  ] as const)('%s with %s reports it as not generated', (framework, forms) => {
    const plan = planFor(manifestFor(framework, forms));
    expect(plan.later).toContain(`frontend.forms: ${forms}`);
    expect(plan.packs.join()).not.toContain('forms-');
  });

  it.each(Object.entries(LIBRARY))('the wizard suggests for %s: %s', (framework, forms) => {
    const question = QUESTIONS.find((q) => q.field === 'frontend.forms')!;
    const answers = { 'frontend.framework': framework };
    expect(defaultValue(question, answers)).toBe(forms);
    expect(choices(question, answers).map((c) => c.id).filter((id) => IDS.forms.includes(id as never))).toEqual([forms]);
  });

  it.each([...PRESETS])('preset %s turns forms on', (name) => {
    const { frontend } = loadPreset(name, { name: 'demo', lang: 'en' });
    expect(frontend.forms).toBe(LIBRARY[frontend.framework]);
  });

  it('[FM-06] reads a manifest written before the field existed', () => {
    const manifest = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' });
    delete (manifest.frontend as Partial<Manifest['frontend']>).forms;
    const parsed = parseManifest(manifest);
    expect(parsed.ok && parsed.manifest.frontend.forms).toBe('none');
  });

  it.each([
    ['react-hook-form', 'react-hook-form'],
    ['@tanstack/vue-form', 'tanstack-form'],
    ['@tanstack/react-form', 'tanstack-form'],
    ['lodash', 'none'],
  ])('detects %s as %s', (dependency, forms) => {
    const files: Record<string, string> = { 'package.json': JSON.stringify({ dependencies: { react: '19.0.0', [dependency]: '1.0.0' } }) };
    expect(detect(memoryRepo(files), { name: 'demo', lang: 'en' }).fields['frontend.forms']!.value).toBe(forms);
  });
});

type Row = { name: string; preset: string; web?: string; mobile?: string; observability?: string; plain?: boolean; noforms?: boolean; noauth?: boolean; i18n?: string; locales?: string; storage?: string; realtime?: boolean };
const workflow = parse(readFileSync(join(__dirname, '../../../.github/workflows/scaffold-e2e.yml'), 'utf8'));
const scaffoldJob = workflow.jobs.scaffold;

// The lines of the job that turn a preset into the variant of the row, run here as CI runs them.
const variant = (row: Row): Manifest => {
  const script: string = scaffoldJob.steps.find((step: { run?: string }) => step.run?.includes('manifest=')).run;
  const edits = script.slice(script.indexOf('manifest='), script.indexOf('node "$cli" scaffold'));
  const root = tempDir();
  writeFiles(root, [{ path: MANIFEST_PATH, content: serializeManifest(loadPreset(row.preset, { name: 'app', lang: 'en' })) }]);
  execFileSync('bash', ['-euo', 'pipefail', '-c', edits], {
    cwd: root,
    env: {
      PATH: process.env.PATH,
      OBSERVABILITY: row.observability ?? '',
      WEB: row.web ?? '',
      MOBILE: row.mobile ?? '',
      PLAIN: row.plain ? 'true' : '',
      NOFORMS: row.noforms ? 'true' : '',
      NOAUTH: row.noauth ? 'true' : '',
      I18N: row.i18n ?? '',
      LOCALES: row.locales ?? '',
      STORAGE: row.storage ?? '',
      REALTIME: row.realtime ? 'true' : '',
    },
  });
  const parsed = parseManifest(parse(readFileSync(join(root, MANIFEST_PATH), 'utf8')));
  if (!parsed.ok) throw new Error(`${row.name}: invalid manifest`);
  return parsed.manifest;
};

describe('scaffold-e2e matrix', () => {
  it.each(scaffoldJob.strategy.matrix.include as Row[])('$name builds the form pack of its web app', (row) => {
    const manifest = variant(row);
    expect(manifest.auth).toBe(row.noauth ? 'none' : 'self-jwt');
    expect(manifest.frontend.forms).toBe(row.noforms ? 'none' : LIBRARY[manifest.frontend.framework]);
    expect(planFor(manifest).later.join()).not.toContain('frontend.forms');
  });
});

// ST-01: CI builds the file uploads in both web frameworks that have a pack.
describe('scaffold-e2e matrix: files', () => {
  it('builds the storage packs', () => {
    const rows = (scaffoldJob.strategy.matrix.include as Row[]).filter((row) => row.storage);
    expect(rows.map((row) => [variant(row).backend.framework, variant(row).frontend.framework, planFor(variant(row)).built.includes('storage')])).toEqual([
      ['nestjs', 'nextjs', true],
      ['nestjs', 'vue-vite', true],
      ['nestjs', 'nuxt', true],
      ['fastapi', 'nextjs', true],
      ['gin', 'nextjs', true],
      ['spring-boot', 'nextjs', true],
      ['nestjs', 'react-vite', true],
    ]);
  });
});

// I18N-16: CI builds the language pack of every web stack.
describe('scaffold-e2e matrix: languages', () => {
  it('builds each web stack with a language pack once', () => {
    const rows = (scaffoldJob.strategy.matrix.include as Row[]).filter((row) => row.i18n && !row.locales && !row.storage && !row.preset.includes('expo'));
    const built = rows.map((row) => planFor(variant(row)).packs.find((pack) => pack.startsWith('i18n-')));
    expect(built.sort()).toEqual(Object.values(WEBS).map((web) => web.i18n.pack).sort());
  });

  it('[I18N-23] builds the mobile app with a language pack and Sentry', () => {
    const rows = (scaffoldJob.strategy.matrix.include as Row[]).filter((row) => row.i18n && row.preset.includes('expo'));
    expect(rows.map((row) => variant(row).infra.observability)).toEqual(['sentry']);
  });

  it('[I18N-14] builds one project with Vietnamese alone', () => {
    const only = (scaffoldJob.strategy.matrix.include as Row[]).filter((row) => row.locales).map((row) => variant(row).i18n);
    expect(only).toEqual([{ locales: ['vi'], defaultLocale: 'vi' }]);
  });
});

describe('form packs', () => {
  it.each(['src/items/schema.ts', 'e2e/forms.spec.ts'])('share the same %s', (path) => {
    expect(readAsset(`stacks/forms-react/overlay/${path}`)).toBe(readAsset(`stacks/forms-vue/overlay/${path}`));
  });
});

describe('project profile', () => {
  it.each(['en', 'vi'] as const)('%s names the form library, and nothing without one', (lang) => {
    const frontend = (forms: Forms) => {
      const manifest = loadPreset('nest-next-pg', { name: 'demo', lang });
      manifest.frontend.forms = forms;
      const content = projectFiles(manifest).find((file) => file.path === 'CLAUDE.md')!.content;
      return String(content).split('\n').find((line) => line.startsWith('- **Frontend:**'))!;
    };
    expect(frontend('react-hook-form')).toContain(', react-hook-form');
    expect(frontend('none')).not.toContain('none');
  });
});

// RT-10: CI runs the live list behind both React proxies, and without sign-in.
describe('scaffold-e2e matrix: realtime', () => {
  it('builds the realtime packs', () => {
    const rows = (scaffoldJob.strategy.matrix.include as Row[]).filter((row) => row.realtime);
    expect(rows.map((row) => [variant(row).frontend.framework, variant(row).auth, planFor(variant(row)).built.includes('realtime')])).toEqual([
      ['nextjs', 'self-jwt', true],
      ['react-vite', 'self-jwt', true],
      ['vue-vite', 'self-jwt', true],
      ['nuxt', 'self-jwt', true],
      ['nextjs', 'none', true],
      ['nextjs', 'none', true],
      ['nextjs', 'self-jwt', true],
      ['nextjs', 'none', true],
      ['nextjs', 'self-jwt', true],
      ['nextjs', 'none', true],
      ['nextjs', 'self-jwt', true],
      ['nextjs', 'none', true],
      ['nextjs', 'self-jwt', true],
    ]);
  });
});
