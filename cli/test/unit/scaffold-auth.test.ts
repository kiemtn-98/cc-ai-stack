// The auth module: which projects get it from "scaffold", and what "add auth self-jwt" does to one without it.
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QUESTIONS } from '../../src/catalog/catalog';
import { add } from '../../src/commands/add';
import { adopt } from '../../src/commands/adopt';
import { remove } from '../../src/commands/remove';
import { update } from '../../src/commands/update';
import { readManaged } from '../../src/fs/writer';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { listFiles } from '../../src/scaffold/overlay';
import { modulesToBuild, planScaffold } from '../../src/scaffold/plan';
import { tempDir } from './helpers';
import { fakeGenerate } from './render-matrix';
import { commit, git, gitEnv, has, managedOf, project, read, write } from './update-helpers';

vi.mock('../../src/scaffold/plan', { spy: true });

const preset = (name = 'nest-next-pg', change: (m: Manifest) => void = () => {}) => {
  const manifest = loadPreset(name, { name: 'demo', lang: 'en' }) as Manifest;
  change(manifest);
  return manifest;
};
const noAuth = (m: Manifest) => void (m.auth = 'none');
const bilingual = (m: Manifest) => void (m.i18n = { defaultLocale: 'vi', locales: ['en', 'vi'] });
const sentry = (m: Manifest) => void (m.infra.observability = 'sentry');

let output: string[];
beforeEach(() => {
  output = [];
  vi.spyOn(console, 'log').mockImplementation((line: string) => void output.push(String(line)));
  for (const [key, value] of Object.entries(gitEnv)) vi.stubEnv(key, value);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const run = (root: string, module: string, id: string, options = {}) => add({ dir: root, lang: 'en', yes: true, module, id, ...options }, fakeGenerate);
const text = () => output.join('\n');
const status = (root: string) => git(root, 'status', '--porcelain', '--untracked-files=all');
const files = (root: string) => listFiles(root).filter((path) => !path.startsWith('.claude-stack/')).sort();
const content = (root: string, path: string) => (path.endsWith('.json') ? JSON.parse(read(root, path)) : read(root, path));

/** A project with "auth: self-jwt" declared and not built, as the version before the auth packs scaffolded it. */
async function unbuilt(change: (m: Manifest) => void = () => {}): Promise<string> {
  vi.mocked(modulesToBuild).mockReturnValueOnce([]);
  return project({ manifest: preset('nest-next-pg', change) });
}

async function expectScaffolded(root: string, manifest: Manifest): Promise<void> {
  const fresh = await project({ manifest });
  expect(files(root)).toEqual(files(fresh));
  for (const path of files(fresh)) expect({ path, content: content(root, path) }).toEqual({ path, content: content(fresh, path) });
  expect(managedOf(root).modules).toEqual(['auth']);
}

describe('planScaffold with auth', () => {
  it.each([['nest-next-pg'], ['nest-react-pg']])('[C-SCF-AUTH-01] %s builds it', (name) => {
    const manifest = preset(name);
    expect(modulesToBuild(manifest)).toEqual(['auth']);
    const plan = planScaffold(manifest, { built: ['auth'] });
    expect(plan.packs).toContain('auth-nestjs');
    expect(plan.packs).toContain('auth-web-react');
    expect(plan.later.join()).not.toContain('auth');
    expect(plan.unsupported).toEqual([]);
  });

  it.each([
    ['none', (m: Manifest) => noAuth(m)],
    ['clerk', (m: Manifest) => void (m.auth = 'clerk')],
    ['self-session', (m: Manifest) => void (m.auth = 'self-session')],
  ])('[C-SCF-AUTH-02] auth %s builds nothing', (value, change) => {
    const manifest = preset('nest-next-pg', change);
    expect(modulesToBuild(manifest)).toEqual([]);
    const plan = planScaffold(manifest, { built: [] });
    expect(plan.packs.filter((pack) => pack.startsWith('auth-'))).toEqual([]);
    expect(plan.later.some((line) => line === `auth: ${value}`)).toBe(value !== 'none');
  });

  // Half a module would lock the API behind a sign-in the client does not have.
  it.each([
    ['fastapi-next-pg', () => {}],
    ['spring-next-pg', () => {}],
    ['gin-next-pg', () => {}],
    ['nest-vue-pg', () => {}],
    ['nest-nuxt-pg', () => {}],
    ['nest-next-expo-pg', () => {}],
    ['nest-next-aws', () => {}],
  ] as const)('leaves auth for later where no pack is complete yet: %s', (name, change) => {
    const manifest = preset(name, change);
    expect(modulesToBuild(manifest)).toEqual([]);
    expect(planScaffold(manifest, { built: [] }).later).toContain('auth: self-jwt');
  });

  it('refuses to render a built module for a stack without a pack', () => {
    const plan = planScaffold(preset('nest-next-expo-pg'), { built: ['auth'] });
    expect(plan.unsupported.join()).toContain('auth');
  });
});

describe('scaffold with auth', () => {
  it('[C-SCF-AUTH-03] records the module and wires it in', async () => {
    const root = await project({ manifest: preset() });
    expect(managedOf(root).modules).toEqual(['auth']);
    expect(read(root, 'apps/api/src/auth/auth.module.ts')).toContain('APP_GUARD');
    expect(read(root, 'apps/web/src/auth/gate.tsx')).not.toContain('return children;\n}');
    expect(read(root, '.env.example')).toMatch(/^JWT_SECRET=.{32,}$/m);
    expect(read(root, 'docker-compose.yml')).toContain('JWT_SECRET: ${JWT_SECRET:-}');
    const prod = read(root, 'docker-compose.prod.yml');
    expect(prod).toContain('JWT_SECRET: ${JWT_SECRET:-}');
    expect(prod).not.toContain('${JWT_SECRET:?');
    expect(read(root, '.env.prod.example')).toMatch(/^JWT_SECRET=$/m);
    expect(read(root, 'scripts/deploy.sh')).toContain('\nrequire_jwt_secret\n');
    expect(read(root, 'scripts/rollback.sh')).toContain('\nrequire_jwt_secret\n');
    expect(read(root, '.github/workflows/ci.yml')).toContain('JWT_SECRET:');
    expect(read(root, 'docs/runbook-deploy.md')).toContain('JWT_SECRET');
  });

  it('records no module and no trace of auth without it', async () => {
    const root = await project({ manifest: preset('nest-next-pg', noAuth) });
    expect(managedOf(root).modules).toBeUndefined();
    for (const path of files(root)) expect({ path, found: /JWT|AUTH_REGISTRATION|require_jwt/.test(read(root, path)) }).toEqual({ path, found: false });
  });

  it.each([
    ['English', () => {}, ['en']],
    ['two languages', bilingual, ['en', 'vi']],
  ] as const)('[C-SCF-AUTH-04] merges the texts of the screens: %s', async (_, change, languages) => {
    const root = await project({ manifest: preset('nest-next-pg', change) });
    const keys = languages.map((language) => {
      const messages = JSON.parse(read(root, `apps/web/src/i18n/messages/${language}.json`)) as { auth: object; items: object };
      expect(messages.items).toBeDefined();
      return Object.keys(messages.auth).sort();
    });
    expect(keys[0]!.length).toBeGreaterThan(0);
    for (const other of keys) expect(other).toEqual(keys[0]);
  });
});

describe('cc-ai-stack add auth self-jwt', () => {
  it.each([
    ['nest-next', () => {}],
    ['nest-next with languages', bilingual],
    ['nest-next with sentry', sentry],
  ] as const)('[C-ADD-AUTH-01] gives %s the files of a scaffold with auth', async (_, change) => {
    const root = await unbuilt(change);
    const before = read(root, '.claude-stack/project.yaml');
    expect(await run(root, 'auth', 'self-jwt')).toBe(0);
    expect(git(root, 'branch', '--show-current').trim()).toBe('chore/cc-ai-stack-add-auth-self-jwt');
    expect(read(root, '.claude-stack/project.yaml')).toBe(before);
    await expectScaffolded(root, preset('nest-next-pg', change));
  });

  it('[C-ADD-AUTH-02] says it is already there', async () => {
    const root = await project({ manifest: preset() });
    expect(await run(root, 'auth', 'self-jwt')).toBe(0);
    expect(text()).toContain('already enabled');
    expect(status(root)).toBe('');
  });

  it('[C-ADD-AUTH-03] sets auth in the manifest when it was none', async () => {
    const root = await project({ manifest: preset('nest-next-pg', noAuth) });
    expect(await run(root, 'auth', 'self-jwt')).toBe(0);
    await expectScaffolded(root, preset());
    expect(read(root, '.claude-stack/project.yaml')).toMatch(/^auth: self-jwt$/m);
  });

  it('[C-ADD-AUTH-04] composes with sentry in either order', async () => {
    const first = await unbuilt();
    expect(await run(first, 'sentry', undefined as unknown as string, { noBranch: true })).toBe(0);
    commit(first);
    expect(await run(first, 'auth', 'self-jwt', { noBranch: true })).toBe(0);
    await expectScaffolded(first, preset('nest-next-pg', sentry));
    const second = await unbuilt();
    expect(await run(second, 'auth', 'self-jwt', { noBranch: true })).toBe(0);
    commit(second);
    expect(await run(second, 'sentry', undefined as unknown as string, { noBranch: true })).toBe(0);
    await expectScaffolded(second, preset('nest-next-pg', sentry));
  });

  it.each([
    ['code under src/auth', (root: string) => write(root, 'apps/api/src/auth/jwt.strategy.ts', 'export {};\n')],
    ['a module of their own', (root: string) => write(root, 'apps/api/src/auth/auth.module.ts', '@Module({ providers: [Mine] })\nexport class AuthModule {}\n')],
    ['a JWT dependency', (root: string) => write(root, 'apps/api/package.json', JSON.stringify({ dependencies: { '@nestjs/jwt': '1' } }))],
    ['a User model', (root: string) => write(root, 'apps/api/prisma/schema.prisma', `${read(root, 'apps/api/prisma/schema.prisma')}\nmodel User {\n  id Int @id\n}\n`)],
  ])('[C-ADD-AUTH-05] refuses a project with %s', async (_, change) => {
    const root = await unbuilt();
    change(root);
    commit(root);
    await expect(run(root, 'auth', 'self-jwt')).rejects.toThrow(/own authentication/);
    expect(status(root)).toBe('');
  });

  it('[C-ADD-AUTH-06] does not switch from another provider', async () => {
    const root = await project({ manifest: preset('nest-next-pg', (m) => void (m.auth = 'clerk')) });
    await expect(run(root, 'auth', 'self-jwt')).rejects.toThrow(/clerk/);
  });

  it('[C-ADD-AUTH-07] refuses a stack without a pack', async () => {
    const root = await project({ manifest: preset('fastapi-next-pg', noAuth) });
    await expect(run(root, 'auth', 'self-jwt')).rejects.toThrow(/No tested stack pack/);
  });

  it('[C-ADD-AUTH-07] refuses a project that was not scaffolded', async () => {
    const root = await project({ code: false });
    await expect(run(root, 'auth', 'self-jwt')).rejects.toThrow(/scaffold/);
  });

  it('[C-ADD-AUTH-08] writes nothing on --dry-run', async () => {
    const root = await unbuilt();
    expect(await run(root, 'auth', 'self-jwt', { dryRun: true, yes: false })).toBe(0);
    expect(status(root)).toBe('');
    expect(text()).toContain('apps/api/src/auth/');
  });

  it('[C-ADD-AUTH-07] refuses an adopted project', async () => {
    const root = tempDir();
    write(root, 'package.json', '{"name":"theirs"}\n');
    git(root, 'init', '-q', '-b', 'main');
    commit(root);
    git(root, 'remote', 'add', 'origin', 'https://github.com/example/theirs.git');
    await adopt({ dir: root, lang: 'en', level: '1', yes: true, noBranch: true });
    commit(root);
    await expect(run(root, 'auth', 'self-jwt')).rejects.toThrow(/adopt/);
    expect(status(root)).toBe('');
  });

  it('[C-ADD-AUTH-08] stops on uncommitted changes', async () => {
    const root = await unbuilt();
    write(root, 'notes.txt', 'mine\n');
    await expect(run(root, 'auth', 'self-jwt')).rejects.toThrow(/uncommitted|commit/i);
    expect(has(root, 'apps/api/prisma/auth.prisma')).toBe(false);
  });

  it('[C-ADD-AUTH-08] changes nothing the second time', async () => {
    const root = await unbuilt();
    expect(await run(root, 'auth', 'self-jwt', { noBranch: true })).toBe(0);
    commit(root);
    expect(await run(root, 'auth', 'self-jwt', { noBranch: true })).toBe(0);
    expect(status(root)).toBe('');
  });

  it('[C-ADD-AUTH-09] remove deletes what was added and keeps what the user changed', async () => {
    const root = await unbuilt();
    await run(root, 'auth', 'self-jwt', { noBranch: true });
    const mine = 'apps/api/src/auth/auth.service.ts';
    write(root, mine, `${read(root, mine)}// mine\n`);
    expect(await remove({ dir: root, lang: 'en', yes: true })).toBe(0);
    expect(read(root, mine)).toContain('// mine');
    expect(has(root, 'apps/api/prisma/auth.prisma')).toBe(false);
    expect(has(root, 'apps/web/src/auth/form.tsx')).toBe(false);
  });

  it('[C-ADD-AUTH-10] says what to run and set', async () => {
    const root = await unbuilt();
    await run(root, 'auth', 'self-jwt');
    for (const part of ['pnpm install', 'pnpm --filter api db:deploy', 'JWT_SECRET', 'AUTH_REGISTRATION', 'e2e/fixtures']) expect(text()).toContain(part);
  });

  it('[C-ADD-AUTH-11] lists the module', async () => {
    const root = await unbuilt();
    expect(await add({ dir: root, lang: 'en' }, fakeGenerate)).toBe(0);
    expect(text()).toContain('auth self-jwt  (available)');
  });

  it.each([
    ['apps/web/src/auth/gate.tsx', (root: string, path: string) => rmSync(join(root, path))],
    ['apps/api/src/app.module.ts', (root: string, path: string) => write(root, path, read(root, path).replaceAll('AuthModule', 'Other'))],
    ['apps/web/e2e/fixtures.ts', (root: string, path: string) => rmSync(join(root, path))],
  ])('[C-ADD-AUTH-12] refuses a project without the foundation: %s', async (path, change) => {
    const root = await unbuilt();
    change(root, path);
    commit(root);
    for (const options of [{}, { dryRun: true, yes: false }]) {
      await expect(run(root, 'auth', 'self-jwt', options)).rejects.toThrow(path);
    }
    expect(status(root)).toBe('');
  });

  it('[C-ADD-AUTH-13] keeps the migrations, models, dependencies and texts of the user', async () => {
    const root = await unbuilt();
    write(root, 'apps/api/prisma/migrations/20270101000000_mine/migration.sql', 'SELECT 1;\n');
    write(root, 'apps/api/prisma/schema.prisma', `${read(root, 'apps/api/prisma/schema.prisma')}\nmodel Note {\n  id Int @id\n}\n`);
    const en = 'apps/web/src/i18n/messages/en.json';
    const messages = JSON.parse(read(root, en)) as Record<string, Record<string, string>>;
    messages.mine = { hello: 'Hello' };
    messages.auth = { signIn: 'Come in' };
    write(root, en, `${JSON.stringify(messages, null, 2)}\n`);
    commit(root);
    expect(await run(root, 'auth', 'self-jwt')).toBe(0);
    expect(has(root, 'apps/api/prisma/migrations/20270101000000_mine/migration.sql')).toBe(true);
    expect(read(root, 'apps/api/prisma/schema.prisma')).toContain('model Note');
    expect(read(root, 'apps/api/prisma/auth.prisma')).toContain('model User');
    const after = JSON.parse(read(root, en)) as Record<string, Record<string, string>>;
    expect(after.mine).toEqual({ hello: 'Hello' });
    expect(after.auth!.signIn).toBe('Come in');
    expect(after.auth!.signOut).toBeTruthy();
  });

  it('[C-ADD-AUTH-13] keeps the change of the user where the two collide, marks it and exits 2', async () => {
    const root = await unbuilt();
    const health = 'apps/api/src/health/health.controller.ts';
    // Their own line where the pack adds "@Public()": the two cannot be merged.
    write(root, health, read(root, health).replace("@Controller('health')", "@Version('1')\n@Controller('health')"));
    commit(root);
    expect(await run(root, 'auth', 'self-jwt')).toBe(2);
    const merged = read(root, health);
    for (const part of ['<<<<<<<', "@Version('1')", '@Public()', '>>>>>>>']) expect(merged).toContain(part);
  });

  it('[C-ADD-AUTH-14] does not add a mobile app yet, and leaves the project as it was', async () => {
    const root = await project({ manifest: preset() });
    await expect(run(root, 'mobile', 'expo')).rejects.toThrow(/auth/);
    expect(status(root)).toBe('');
  });
});

describe('[C-CAT-01] auth in the catalog', () => {
  it('offers self-jwt as built and self-session as not', () => {
    const tier = (id: string) => QUESTIONS.find((q) => q.field === 'auth')!.options!.find((o) => o.id === id)!.tier;
    expect([tier('self-jwt'), tier('self-session'), tier('better-auth')]).toEqual(['T1', 'T2', 'T2']);
  });
});

describe('a project and its modules', () => {
  it('[C-UPD-01] update adds nothing of auth to a project without it', async () => {
    const root = await unbuilt();
    await update({ dir: root, lang: 'en', yes: true });
    expect(status(root)).toBe('');
    expect(has(root, 'apps/api/prisma/auth.prisma')).toBe(false);
  });

  it('[C-UPD-03] update keeps the files of a project with auth as they are', async () => {
    const root = await project({ manifest: preset() });
    await update({ dir: root, lang: 'en', yes: true });
    expect(status(root)).toBe('');
  });

  it('[C-UPD-02] update brings a tracked auth file up to date', async () => {
    const root = await project({ manifest: preset() });
    const { asOlder } = await import('./update-helpers');
    asOlder(root, 'docker-compose.yml', (current) => current.replace(/\n\s*AUTH_REGISTRATION: .*/, ''));
    commit(root);
    await update({ dir: root, lang: 'en', yes: true });
    expect(read(root, 'docker-compose.yml')).toContain('AUTH_REGISTRATION');
  });

  it('[C-MAN-01] reads a record without modules, and refuses a wrong one', () => {
    const root = tempDir();
    mkdirSync(join(root, '.claude-stack'));
    write(root, '.claude-stack/managed.json', '{ "schemaVersion": 1, "files": {} }');
    expect(readManaged(root).modules).toBeUndefined();
    write(root, '.claude-stack/managed.json', '{ "schemaVersion": 1, "files": {}, "modules": "auth" }');
    expect(() => readManaged(root)).toThrow(/managed\.json/);
  });
});
