import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { QUESTIONS } from '../../src/catalog/catalog';
import { writeFiles } from '../../src/fs/writer';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { choices, defaultValue } from '../../src/questions/engine';
import { projectFiles } from '../../src/render/project';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { WEBS } from '../../src/scaffold/stacks';
import { planFor, tempDir } from './helpers';

type Ui = Manifest['frontend']['ui'];
const manifestFor = (framework: string, ui: Ui = ['tailwind']) => {
  const manifest = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' });
  manifest.frontend.framework = framework as Manifest['frontend']['framework'];
  manifest.frontend.ui = ui;
  // The form library belongs to one framework: scaffold-web-forms.test.ts covers it.
  manifest.frontend.forms = 'none';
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

const REACT = ['nextjs', 'react-vite'];
const ALL = Object.keys(WEBS);

describe('web UI', () => {
  it.each(ALL)('[UI-01] %s has Tailwind, so it is not left for later', (framework) => {
    const { later, unsupported } = planFor(manifestFor(framework));
    expect(unsupported).toEqual([]);
    expect(later.join()).not.toContain('frontend.ui');
  });

  it.each(REACT)('[UI-02] %s with shadcn gets its components and components.json', async (framework) => {
    const manifest = manifestFor(framework, ['tailwind', 'shadcn']);
    expect(planFor(manifest).later.join()).not.toContain('frontend.ui');
    const { read, has, pkg } = await scaffold(manifest);
    const config = JSON.parse(read('components.json'));
    expect(has(config.tailwind.css)).toBe(true);
    expect(config.rsc).toBe(framework === 'nextjs');
    expect(read('src/components/ui/button.tsx')).toContain('buttonVariants');
    expect(pkg().dependencies).toMatchObject({ 'radix-ui': expect.any(String), cn: expect.any(String) });
  });

  it.each(REACT)('[UI-02] %s without shadcn keeps the plain components', async (framework) => {
    const { read, has, pkg } = await scaffold(manifestFor(framework));
    expect(has('components.json')).toBe(false);
    expect(read('src/components/ui/button.tsx')).not.toContain('buttonVariants');
    expect(pkg().dependencies).not.toHaveProperty('radix-ui');
  });

  it.each(['vue-vite', 'nuxt'])('[UI-03] %s reports shadcn as not generated', (framework) => {
    const plan = planFor(manifestFor(framework, ['tailwind', 'shadcn']));
    expect(plan.later).toContain('frontend.ui: shadcn');
    expect(plan.packs).not.toContain('ui-shadcn');
  });

  it.each([
    ['nextjs', true],
    ['react-vite', true],
    ['vue-vite', false],
    ['nuxt', false],
  ])('[UI-03] the wizard with %s offers and suggests shadcn: %s', (framework, offered) => {
    const question = QUESTIONS.find((q) => q.field === 'frontend.ui')!;
    const answers = { 'frontend.framework': framework };
    expect(choices(question, answers).some((c) => c.id === 'shadcn')).toBe(offered);
    expect((defaultValue(question, answers) as string[]).includes('shadcn')).toBe(offered);
  });

  // A choice marked as tested has to be generated, so it cannot silently end up in the "for later" list again.
  it('[UI-07] generates every T1 choice of frontend.*', () => {
    const tested = (field: string) => QUESTIONS.find((q) => q.field === field)!.options!.filter((o) => o.tier === 'T1').map((o) => o.id);
    expect(tested('frontend.framework').sort()).toEqual([...ALL].sort());
    for (const framework of tested('frontend.framework')) {
      for (const field of ['frontend.ui', 'frontend.state'] as const) {
        for (const id of tested(field).filter((id) => id !== 'shadcn' || REACT.includes(framework))) {
          const manifest = manifestFor(framework);
          manifest.frontend[field.split('.')[1] as 'ui' | 'state'] = [id] as never;
          expect(planFor(manifest).later.filter((l) => l.startsWith('frontend.')), `${framework} ${id}`).toEqual([]);
        }
      }
      const question = QUESTIONS.find((q) => q.field === 'frontend.forms')!;
      for (const { id } of choices(question, { 'frontend.framework': framework }).filter((c) => tested('frontend.forms').includes(c.id))) {
        const manifest = manifestFor(framework);
        manifest.frontend.forms = id as Manifest['frontend']['forms'];
        expect(planFor(manifest).later.filter((l) => l.startsWith('frontend.')), `${framework} ${id}`).toEqual([]);
      }
    }
  });

  it.each(['nest-next-pg', 'nest-react-pg', 'fastapi-next-pg', 'spring-next-pg', 'gin-next-pg', 'nest-next-aws', 'nest-next-expo-pg'])(
    'the React preset %s uses shadcn',
    (preset) => {
      expect(loadPreset(preset, { name: 'demo', lang: 'en' }).frontend.ui).toEqual(['tailwind', 'shadcn']);
    },
  );
});

describe('realtime', () => {
  const api = (values: Manifest['backend']['api']) => {
    const manifest = manifestFor('nextjs');
    manifest.backend.api = values;
    return planFor(manifest);
  };

  it('[RT-01] is not built without a web app to show the changes', () => {
    const manifest = manifestFor('none');
    manifest.backend.api = ['rest', 'realtime'];
    const plan = planFor(manifest);
    expect(plan.built).not.toContain('realtime');
    expect(plan.later).toContain('backend.api: realtime');
  });

  it('[RT-21] reaches the mobile app too, and only with realtime', () => {
    const manifest = loadPreset('nest-next-expo-pg', { name: 'demo', lang: 'en' });
    manifest.backend.api = ['rest', 'realtime'];
    const plan = planFor(manifest);
    expect(plan.packs).toContain('realtime-expo');
    expect(plan.values.MOBILE_LIVE_HOOK).toContain('useLiveItems');
    manifest.backend.api = ['rest'];
    expect(planFor(manifest).packs).not.toContain('realtime-expo');
    expect(planFor(manifest).values.MOBILE_LIVE_HOOK).toBe('');
  });

  it('is built for Spring Boot, with the trigger in the first migration', () => {
    const manifest = manifestFor('nextjs');
    manifest.backend = { ...manifest.backend, framework: 'spring-boot', api: ['rest', 'realtime'] };
    manifest.language = 'java';
    manifest.data.orm = 'hibernate';
    manifest.workflow.unit = 'junit';
    const plan = planFor(manifest);
    expect(plan.packs.indexOf('realtime-auth-spring')).toBeGreaterThan(plan.packs.indexOf('realtime-spring'));
    expect(plan.values.FLYWAY_REALTIME).toContain('$$ BEGIN');
    expect(plan.values.PG_DRIVER_SCOPE).toBe('');
    manifest.backend.api = ['rest'];
    expect(planFor(manifest).values.FLYWAY_REALTIME).toBe('');
    expect(planFor(manifest).values.SPRING_ASYNC_PERMIT).toBe('');
    expect(planFor(manifest).values.PG_DRIVER_SCOPE).toContain('<scope>runtime</scope>');
  });

  it.each(['nextjs', 'react-vite', 'vue-vite', 'nuxt'] as const)('is built for NestJS with %s, with the sign-in variant', (web) => {
    const manifest = manifestFor(web);
    manifest.backend.api = ['rest', 'realtime'];
    const plan = planFor(manifest);
    expect(plan.built).toContain('realtime');
    expect(plan.later.join()).not.toContain('backend.api');
    expect(plan.packs.indexOf('realtime-auth-nestjs')).toBeGreaterThan(plan.packs.indexOf('realtime-nestjs'));
    manifest.auth = 'none';
    expect(planFor(manifest).packs).toContain('realtime-nestjs');
    expect(planFor(manifest).packs).not.toContain('realtime-auth-nestjs');
  });

  it('is built for FastAPI, with the trigger in the first migration', () => {
    const manifest = manifestFor('nextjs');
    manifest.backend = { ...manifest.backend, framework: 'fastapi', api: ['rest', 'realtime'] };
    manifest.language = 'python';
    manifest.data.orm = 'sqlalchemy';
    manifest.workflow.unit = 'pytest';
    const plan = planFor(manifest);
    expect(plan.packs.indexOf('realtime-auth-fastapi')).toBeGreaterThan(plan.packs.indexOf('realtime-fastapi'));
    expect(plan.values.ALEMBIC_REALTIME).toContain('pg_notify');
    manifest.backend.api = ['rest'];
    expect(planFor(manifest).values.ALEMBIC_REALTIME).toBe('');
    expect(planFor(manifest).values.PY_EVENTS_ROUTE).toBe('');
  });

  it('is built for Gin, with the trigger in the first migration', () => {
    const manifest = manifestFor('nextjs');
    manifest.backend = { ...manifest.backend, framework: 'gin', api: ['rest', 'realtime'] };
    manifest.language = 'go';
    manifest.data.orm = 'gorm';
    manifest.workflow.unit = 'go-test';
    const plan = planFor(manifest);
    expect(plan.packs.indexOf('realtime-auth-gin')).toBeGreaterThan(plan.packs.indexOf('realtime-gin'));
    expect(plan.packs.indexOf('realtime-gin')).toBeGreaterThan(plan.packs.indexOf('pg-gorm-goose'));
    expect(plan.values.GOOSE_REALTIME).toContain('$$ BEGIN');
    manifest.backend.api = ['rest'];
    expect(planFor(manifest).values.GOOSE_REALTIME).toBe('');
  });

  it.each([[['realtime']], [['rest', 'graphql']], [['rest', 'trpc']], [['grpc']], [['rest', 'realtime', 'grpc']], [[]]])(
    '[RT-02] %j is still unsupported',
    (values) => {
      expect(api(values as Manifest['backend']['api']).unsupported.join()).toContain('backend.api');
    },
  );

  it('[RT-03] plain REST leaves nothing about the API', () => {
    const plan = api(['rest']);
    expect(plan.unsupported).toEqual([]);
    expect(plan.later.join()).not.toContain('backend.api');
  });
});
