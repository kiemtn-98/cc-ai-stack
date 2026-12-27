// The places sign-in plugs into. A later pack replaces the empty files, so every variant has to ship them,
// wired in, and no pack applied afterwards may drop the wiring.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeFiles } from '../../src/fs/writer';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { tempDir } from './helpers';

const fakeGenerate: Generate = async (step, cwd) => {
  const app = join(cwd, step.app);
  mkdirSync(app, { recursive: true });
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'generated', scripts: {} }));
};

async function scaffold(preset: string, mutate: (m: Manifest) => void = () => {}): Promise<string> {
  const manifest = loadPreset(preset, { name: 'demo', lang: 'en' });
  mutate(manifest);
  const root = tempDir();
  writeFiles(root, projectFiles(manifest));
  await runScaffold(root, manifest, fakeGenerate);
  return root;
}

const read = (root: string, path: string): string => readFileSync(join(root, path), 'utf8');

/** Sentry and a second language add the packs that replace entry points and screens. */
const everything = (m: Manifest) => {
  m.infra.observability = 'sentry';
  m.i18n = { defaultLocale: 'vi', locales: ['en', 'vi'] };
};

const nest = (root: string) => {
  expect(read(root, 'apps/api/src/auth/auth.module.ts')).toContain('export class AuthModule {}');
  expect(read(root, 'apps/api/src/app.module.ts')).toMatch(/imports: \[[^\]]*\bAuthModule\b/);
  // One database client, shared: a provider of AppModule alone could not be injected into AuthModule.
  expect(read(root, 'apps/api/src/prisma/prisma.module.ts')).toMatch(/@Global\(\)[\s\S]*exports: \[PrismaService\]/);
  expect(read(root, 'apps/api/src/app.module.ts')).not.toMatch(/providers: \[[^\]]*PrismaService/);
};
const fastapi = (root: string) => {
  expect(existsSync(join(root, 'apps/api/src/app/auth_setup.py'))).toBe(true);
  const main = read(root, 'apps/api/src/app/main.py');
  expect(main).toContain('auth_setup.register(api)');
  expect(main).toContain('api.include_router(items.router, dependencies=auth_setup.protected())');
};
const gin = (root: string) => {
  expect(read(root, 'apps/api/internal/app/auth.go')).toContain('func protect(');
  expect(read(root, 'apps/api/internal/app/app.go')).toContain('protect(cfg, database, o.Getenv, items.Routes(database.Items()))');
};
const react = (root: string) => {
  expect(existsSync(join(root, 'apps/web/src/auth/gate.tsx'))).toBe(true);
  expect(read(root, 'apps/web/src/components/app-shell.tsx')).toContain('<AuthGate>{children}</AuthGate>');
  expect(read(root, 'apps/web/src/lib/api.ts')).toContain('await renewSession(path)');
};
const vue = (root: string) => {
  expect(existsSync(join(root, 'apps/web/src/auth/AuthGate.vue'))).toBe(true);
  const shell = read(root, 'apps/web/src/components/AppShell.vue');
  expect(shell).toContain("import AuthGate from '../auth/AuthGate.vue';");
  expect(shell).toMatch(/<AuthGate>\s*<slot \/>\s*<\/AuthGate>/);
  expect(read(root, 'apps/web/src/lib/api.ts')).toContain('await renewSession(path)');
};
const expo = (root: string) => {
  expect(read(root, 'apps/mobile/src/app/_layout.tsx')).toContain('<AuthGate>');
  expect(read(root, 'apps/mobile/src/lib/api.ts')).toContain('authFetch(');
  expect(read(root, 'apps/mobile/src/items/api.ts')).toContain('api<');
  expect(existsSync(join(root, 'apps/mobile/src/auth/session.ts'))).toBe(true);
};
const browserTests = (root: string) => {
  const directory = join(root, 'apps/web/e2e');
  const specs = readdirSync(directory).filter((name) => name.endsWith('.spec.ts'));
  expect(specs.length).toBeGreaterThan(0);
  expect(read(root, 'apps/web/e2e/fixtures.ts')).toContain("export * from '@playwright/test';");
  // A spec that takes "test" from Playwright itself would run without the signed-in account.
  for (const spec of specs) expect(read(root, `apps/web/e2e/${spec}`), spec).not.toMatch(/^import [^\n]*from '@playwright\/test';/m);
};

type Check = (root: string) => void;
const variants: [string, string, Check[], ((m: Manifest) => void)?][] = [
  ['nest + next', 'nest-next-pg', [nest, react]],
  ['nest + react + forms + sentry + languages', 'nest-react-pg', [nest, react], everything],
  ['nest + vue + sentry + languages', 'nest-vue-pg', [nest, vue], everything],
  ['nest + nuxt', 'nest-nuxt-pg', [nest, vue]],
  ['nest + next + expo + sentry + languages', 'nest-next-expo-pg', [nest, react, expo], everything],
  ['fastapi', 'fastapi-next-pg', [fastapi, react]],
  // CORS replaces main.py.
  ['fastapi + expo', 'fastapi-next-pg', [fastapi, expo], (m) => { m.type = 'web-mobile'; m.mobile = 'expo'; }],
  ['gin', 'gin-next-pg', [gin, react]],
  ['gin + sentry', 'gin-next-pg', [gin], everything],
  ['spring', 'spring-next-pg', [react]],
];

describe('[C-SCF-AUTH-05] the places sign-in plugs into', () => {
  it.each(variants)('%s', async (_, preset, checks, mutate) => {
    const root = await scaffold(preset, mutate);
    for (const check of checks) check(root);
    browserTests(root);
  });

  it('lets a later model live in its own Prisma file', async () => {
    const root = await scaffold('nest-next-pg');
    expect(read(root, 'apps/api/prisma.config.ts')).toContain("schema: 'prisma',");
  });
});
