import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { QUESTIONS } from '../../src/catalog/catalog';
import { IDS } from '../../src/catalog/ids';
import { detect } from '../../src/detect/detect';
import { memoryRepo } from '../../src/detect/repo';
import { writeFiles } from '../../src/fs/writer';
import { parseManifest, type Manifest } from '../../src/manifest/schema';
import { loadPreset, PRESETS } from '../../src/presets';
import { choices, defaultValue } from '../../src/questions/engine';
import { projectFiles } from '../../src/render/project';
import { planScaffold } from '../../src/scaffold/plan';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { WEBS } from '../../src/scaffold/stacks';
import { tempDir } from './helpers';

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
    expect(planScaffold(manifest).later.join()).not.toContain('frontend.forms');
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
    const plan = planScaffold(manifestFor(framework, forms));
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
