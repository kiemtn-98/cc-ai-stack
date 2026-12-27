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
  it.each([
    ['nest-next-pg', 'auth-nestjs'],
    ['nest-react-pg', 'auth-nestjs'],
    ['fastapi-next-pg', 'auth-fastapi'],
    ['spring-next-pg', 'auth-spring'],
    ['gin-next-pg', 'auth-gin'],
  ])('[C-SCF-AUTH-01] %s builds it', (name, pack) => {
    const manifest = preset(name);
    expect(modulesToBuild(manifest)).toEqual(['auth']);
    const plan = planScaffold(manifest, { built: ['auth'] });
    expect(plan.packs).toContain(pack);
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

  it.each([
    ['nest-vue-pg', ['auth-web', 'auth-web-vue']],
    ['nest-nuxt-pg', ['auth-web', 'auth-web-vue']],
    ['nest-next-expo-pg', ['auth-web', 'auth-web-react', 'auth-expo']],
    ['nest-next-aws', ['auth-web', 'auth-web-react', 'auth-aws-terraform']],
  ])('[C-SCF-AUTH-01] %s builds the parts of every app and of its target', (name, packs) => {
    const manifest = preset(name);
    expect(modulesToBuild(manifest)).toEqual(['auth']);
    const plan = planScaffold(manifest, { built: ['auth'] });
    expect(plan.packs.filter((pack) => pack.startsWith('auth-'))).toEqual(['auth-nestjs', ...packs]);
    expect(plan.later.join()).not.toContain('auth');
    expect(plan.unsupported).toEqual([]);
  });

  it('refuses to render a built module for a stack without a pack', () => {
    const plan = planScaffold(preset('nest-next-pg', (m) => void (m.frontend.framework = 'sveltekit')), { built: ['auth'] });
    expect(plan.unsupported.join()).toContain('auth (part of this project)');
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
    const root = await unbuilt();
    write(root, '.claude-stack/project.yaml', read(root, '.claude-stack/project.yaml').replace('framework: nextjs', 'framework: sveltekit'));
    commit(root);
    await expect(run(root, 'auth', 'self-jwt')).rejects.toThrow(/No tested stack pack/);
    expect(status(root)).toBe('');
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

  it('[C-ADD-AUTH-14] adds a mobile app with its sign-in screen', async () => {
    const root = await project({ manifest: preset() });
    expect(await run(root, 'mobile', 'expo')).toBe(0);
    expect(read(root, 'apps/mobile/src/auth/gate.tsx')).toContain('signOut');
    await expectScaffolded(root, preset('nest-next-pg', (m) => void (m.mobile = 'expo')));
  });
});

// The same files whether the module came with "scaffold" or with "add", on the screens and targets too.
describe('add auth on the other screens and targets', () => {
  const aws = (m: Manifest) => { m.infra.target = 'aws-ecs'; m.infra.iac = 'terraform'; };

  it.each([
    ['nest-vue-pg', () => {}],
    ['nest-nuxt-pg', bilingual],
    ['nest-next-expo-pg', () => {}],
    ['nest-next-expo-pg', bilingual],
    ['nest-next-pg', aws],
    ['spring-next-pg', aws],
  ] as const)('[C-ADD-AUTH-01] %s gets the files of a scaffold', async (name, change) => {
    vi.mocked(modulesToBuild).mockReturnValueOnce([]);
    const root = await project({ manifest: preset(name, change) });
    expect(await run(root, 'auth', 'self-jwt')).toBe(0);
    await expectScaffolded(root, preset(name, change));
  });

  it('[C-ADD-AUTH-10] asks for "terraform apply" first on AWS, and the deploy script insists on it', async () => {
    vi.mocked(modulesToBuild).mockReturnValueOnce([]);
    const root = await project({ manifest: preset('nest-next-pg', aws) });
    expect(await run(root, 'auth', 'self-jwt')).toBe(0);
    expect(text()).toContain('terraform plan');
    expect(text()).not.toContain('on every server');
    expect(read(root, 'scripts/aws-deploy.sh')).toContain('has no JWT_SECRET');
  });

  it('[C-ADD-AUTH-12] refuses a mobile app without the places of sign-in', async () => {
    vi.mocked(modulesToBuild).mockReturnValueOnce([]);
    const root = await project({ manifest: preset('nest-next-expo-pg') });
    write(root, 'apps/mobile/src/items/api.ts', 'export const listItems = () => fetch("/api/items");\n');
    commit(root);
    await expect(run(root, 'auth', 'self-jwt')).rejects.toThrow(/apps\/mobile\/src\/items\/api\.ts/);
    expect(status(root)).toBe('');
  });

  // An app generated before the components: the new sign-in screen would not compile there.
  it.each(['theme.ts', 'components/ui/field.tsx', 'lib/api.ts'])('[MUI-15] refuses a mobile app without src/%s', async (path) => {
    vi.mocked(modulesToBuild).mockReturnValueOnce([]);
    const root = await project({ manifest: preset('nest-next-expo-pg') });
    rmSync(join(root, 'apps/mobile/src', path));
    commit(root);
    await expect(run(root, 'auth', 'self-jwt')).rejects.toThrow(`apps/mobile/src/${path}`);
    expect(status(root)).toBe('');
  });

  it('[C-SCF-AUTH-04] puts the texts into the mobile app too', async () => {
    const root = await project({ manifest: preset('nest-next-expo-pg', bilingual) });
    const vi = JSON.parse(read(root, 'apps/mobile/src/i18n/messages/vi.json')) as { auth: { signIn: string } };
    expect(vi.auth.signIn).toBe('Đăng nhập');
    expect(JSON.parse(read(root, 'apps/mobile/package.json')).dependencies['expo-secure-store']).toBeDefined();
  });
});

describe('auth on FastAPI', () => {
  const fastapi = 'fastapi-next-pg';
  const api = (path: string) => `apps/api/${path}`;

  it('[C-SCF-AUTH-03] wires it into the project', async () => {
    const root = await project({ manifest: preset(fastapi) });
    expect(managedOf(root).modules).toEqual(['auth']);
    expect(read(root, api('src/app/auth_setup.py'))).toContain('require_user');
    expect(read(root, api('pyproject.toml'))).toMatch(/"argon2-cffi==[\d.]+",\n\s+"pyjwt==[\d.]+",\n\s+"fastapi==/);
    expect(read(root, api('migrations/env.py'))).toContain('app.auth');
  });

  it('adds nothing of it without the module', async () => {
    const root = await project({ manifest: preset(fastapi, noAuth) });
    for (const path of files(root)) expect({ path, found: /argon2|pyjwt|JWT_SECRET/.test(read(root, path)) }).toEqual({ path, found: false });
    expect(has(root, api('src/app/auth'))).toBe(false);
  });

  it('[C-ADD-AUTH-01] add gives the files of a scaffold with auth', async () => {
    const root = await project({ manifest: preset(fastapi, noAuth) });
    expect(await run(root, 'auth', 'self-jwt')).toBe(0);
    await expectScaffolded(root, preset(fastapi));
    for (const part of ['pnpm install', '(cd apps && uv lock --directory api)', 'pnpm --filter api db:deploy']) expect(text()).toContain(part);
  });

  it.each([
    ['code under src/app/auth', (root: string) => write(root, api('src/app/auth/jwt.py'), '')],
    ['a filled auth_setup.py', (root: string) => write(root, api('src/app/auth_setup.py'), 'def protected() -> list:\n    return [mine]\n')],
    ['a JWT dependency', (root: string) => write(root, api('pyproject.toml'), `${read(root, api('pyproject.toml'))}\n[dependency-groups.x]\ny = ["python-jose==3.5.0"]\n`)],
    ['a users table', (root: string) => write(root, api('src/app/models.py'), `${read(root, api('src/app/models.py'))}\nclass Account(Base):\n    __tablename__ = "users"\n`)],
  ])('[C-ADD-AUTH-05] refuses a project with %s', async (_, change) => {
    const root = await project({ manifest: preset(fastapi, noAuth) });
    change(root);
    commit(root);
    await expect(run(root, 'auth', 'self-jwt')).rejects.toThrow(/own authentication/);
    expect(status(root)).toBe('');
  });

  it('[C-ADD-AUTH-12] refuses a project without the foundation', async () => {
    const root = await project({ manifest: preset(fastapi, noAuth) });
    rmSync(join(root, api('src/app/auth_setup.py')));
    commit(root);
    await expect(run(root, 'auth', 'self-jwt')).rejects.toThrow('apps/api/src/app/auth_setup.py');
    expect(status(root)).toBe('');
  });
});

describe('auth on Spring Boot', () => {
  const spring = 'spring-next-pg';
  const api = (path: string) => `apps/api/${path}`;
  const main = 'src/main/java/com/example/api';

  it('[C-SCF-AUTH-03] wires it into the project', async () => {
    const root = await project({ manifest: preset(spring) });
    expect(managedOf(root).modules).toEqual(['auth']);
    expect(has(root, api(`${main}/security/SecurityConfig.java`))).toBe(true);
    // One name per line: on one line the secret scan takes the last of them for a key.
    const artifacts = [
      'spring-boot-starter-security',
      'spring-security-oauth2-jose',
      'bcprov-jdk18on',
    ];
    for (const artifact of artifacts) expect(read(root, api('pom.xml'))).toContain(artifact);
  });

  it('signs in the requests of the Sentry test, which calls a protected route', async () => {
    const root = await project({ manifest: preset('spring-next-pg', (m) => void (m.infra.observability = 'sentry')) });
    const sentryTest = 'apps/api/src/test/java/com/example/api/observability/SentryReportingTest.java';
    expect(read(root, sentryTest)).toContain('com.example.api.security.SignedIn.class');
  });

  it('gives its tests the issuer of the project, whatever it is called', async () => {
    const root = await project({ manifest: preset('spring-next-pg') });
    const test = read(root, 'apps/api/src/test/java/com/example/api/security/AuthControllerTest.java');
    expect(test).toContain('.issuer("demo")');
    expect(test).not.toContain('"app"');
  });

  it('adds nothing of it without the module', async () => {
    const root = await project({ manifest: preset(spring, noAuth) });
    for (const path of files(root)) expect({ path, found: /bcprov|starter-security|JWT_SECRET/.test(read(root, path)) }).toEqual({ path, found: false });
  });

  it('[C-ADD-AUTH-01] add gives the files of a scaffold with auth', async () => {
    const root = await project({ manifest: preset(spring, noAuth) });
    expect(await run(root, 'auth', 'self-jwt')).toBe(0);
    await expectScaffolded(root, preset(spring));
  });

  it.each([
    ['code under security/', (root: string) => write(root, api(`${main}/security/Mine.java`), '')],
    ['a security dependency', (root: string) => write(root, api('pom.xml'), `${read(root, api('pom.xml'))}<artifactId>spring-boot-starter-security</artifactId>`)],
    ['a users table', (root: string) => write(root, api('src/main/resources/db/migration/V2__mine.sql'), 'create table users (id int);')],
  ])('[C-ADD-AUTH-05] refuses a project with %s', async (_, change) => {
    const root = await project({ manifest: preset(spring, noAuth) });
    change(root);
    commit(root);
    await expect(run(root, 'auth', 'self-jwt')).rejects.toThrow(/own authentication/);
    expect(status(root)).toBe('');
  });
});

describe('auth on Gin', () => {
  const gin = 'gin-next-pg';
  const api = (path: string) => `apps/api/${path}`;

  it('[C-SCF-AUTH-03] wires it into the project', async () => {
    const root = await project({ manifest: preset(gin) });
    expect(managedOf(root).modules).toEqual(['auth']);
    expect(read(root, api('internal/app/auth.go'))).toContain('auth.NewService');
    expect(read(root, api('go.mod'))).toContain('github.com/golang-jwt/jwt/v5');
    expect(read(root, api('openapi/openapi.yaml'))).toContain('/api/auth/login:');
  });

  it('adds nothing of it without the module', async () => {
    const root = await project({ manifest: preset(gin, noAuth) });
    for (const path of files(root)) expect({ path, found: /golang-jwt|api\/auth|JWT_SECRET/.test(read(root, path)) }).toEqual({ path, found: false });
  });

  it('[C-ADD-AUTH-01] add gives the files of a scaffold with auth', async () => {
    const root = await project({ manifest: preset(gin, noAuth) });
    expect(await run(root, 'auth', 'self-jwt')).toBe(0);
    await expectScaffolded(root, preset(gin));
    expect(text()).toContain('(cd apps && go -C api mod tidy)');
  });

  it.each([
    ['code under internal/auth', (root: string) => write(root, api('internal/auth/mine.go'), 'package auth\n')],
    ['a filled auth.go', (root: string) => write(root, api('internal/app/auth.go'), 'package app\n')],
    ['a JWT dependency', (root: string) => write(root, api('go.mod'), `${read(root, api('go.mod'))}require github.com/golang-jwt/jwt/v5 v5.0.0\n`)],
    ['a users table', (root: string) => write(root, api('migrations/00002_mine.sql'), 'CREATE TABLE users (id int);')],
  ])('[C-ADD-AUTH-05] refuses a project with %s', async (_, change) => {
    const root = await project({ manifest: preset(gin, noAuth) });
    change(root);
    commit(root);
    await expect(run(root, 'auth', 'self-jwt')).rejects.toThrow(/own authentication/);
    expect(status(root)).toBe('');
  });

  it('[C-ADD-AUTH-12] refuses a project without the foundation', async () => {
    const root = await project({ manifest: preset(gin, noAuth) });
    rmSync(join(root, api('internal/app/sign_in_test.go')));
    commit(root);
    await expect(run(root, 'auth', 'self-jwt')).rejects.toThrow('apps/api/internal/app/sign_in_test.go');
    expect(status(root)).toBe('');
  });
});

describe('[C-ADD-AUTH-04] Gin takes Sentry after auth, once "go mod tidy" has rewritten go.mod', () => {
  // What tidy does: the packages the code imports are added, and the tool moves to the indirect block.
  const tidy = (root: string) => {
    const path = 'apps/api/go.mod';
    const text = read(root, path)
      .replace('\thonnef.co/go/tools v0.8.2\n', '')
      .replace('\tgithub.com/pressly', '\tgithub.com/jackc/pgx/v5 v5.12.0\n\tgithub.com/pressly')
      .replace('\ntool ', '\nrequire (\n\thonnef.co/go/tools v0.8.2 // indirect\n)\n\ntool ');
    write(root, path, text);
    commit(root);
  };

  it('keeps go.mod without a conflict', async () => {
    const root = await project({ manifest: preset('gin-next-pg', noAuth) });
    await run(root, 'auth', 'self-jwt');
    commit(root);
    tidy(root);
    expect(await add({ dir: root, lang: 'en', yes: true, module: 'sentry' }, fakeGenerate)).toBe(0);
    const mod = read(root, 'apps/api/go.mod');
    expect(mod).not.toContain('<<<<<<<');
    for (const name of ['sentry-go/gin', 'golang-jwt', 'jackc/pgx', 'honnef.co/go/tools v0.8.2 // indirect']) expect(mod).toContain(name);
  });
});

describe('[C-ADD-AUTH-05] authentication written anywhere in the project', () => {
  const api = 'apps/api/src';
  it.each([
    ['a model in a package of its own', `${api}/app/users/models.py`, 'class User(Base):\n    __tablename__ = "users"\n'],
    ['a migration that creates the table', 'apps/api/migrations/versions/0002_mine.py', 'revision = "a1"\ndown_revision = "0001"\nop.create_table(\n    "users",\n)\n'],
  ])('[C-ADD-AUTH-05] refuses a FastAPI project with %s', async (_, path, text) => {
    const root = await project({ manifest: preset('fastapi-next-pg', noAuth) });
    write(root, path, text);
    commit(root);
    await expect(run(root, 'auth', 'self-jwt')).rejects.toThrow(/own authentication/);
    expect(status(root)).toBe('');
  });

  it('takes a Gin project checked out with Windows line endings', async () => {
    const root = await project({ manifest: preset('gin-next-pg', noAuth) });
    const path = 'apps/api/internal/app/auth.go';
    write(root, path, read(root, path).replace(/\n/g, '\r\n'));
    commit(root);
    expect(await run(root, 'auth', 'self-jwt', { dryRun: true, yes: false })).toBe(0);
  });

  it('[C-ADD-AUTH-12] refuses a Spring project without its application class', async () => {
    const root = await project({ manifest: preset('spring-next-pg', noAuth) });
    rmSync(join(root, 'apps/api/src/main/java/com/example/api/Application.java'));
    commit(root);
    await expect(run(root, 'auth', 'self-jwt')).rejects.toThrow('Application.java');
  });
});

describe('[C-ADD-AUTH-13] the migration of auth comes after those of the project', () => {
  const added = async (name: string, mine: Record<string, string>) => {
    const root = await project({ manifest: preset(name, noAuth) });
    for (const [path, text] of Object.entries(mine)) write(root, path, text);
    commit(root);
    expect(await run(root, 'auth', 'self-jwt')).toBe(0);
    return root;
  };
  const flyway = 'apps/api/src/main/resources/db/migration';
  const goose = 'apps/api/migrations';
  const alembic = 'apps/api/migrations/versions';
  const revision = (id: string, down: string) => `revision = "${id}"\ndown_revision = ${down}\n`;

  it('takes the next Flyway version', async () => {
    const root = await added('spring-next-pg', { [`${flyway}/V2__notes.sql`]: 'SELECT 1;\n', [`${flyway}/V7_1__more.sql`]: 'SELECT 1;\n' });
    expect(has(root, `${flyway}/V8__auth.sql`)).toBe(true);
    expect(has(root, `${flyway}/V2__auth.sql`)).toBe(false);
    expect(managedOf(root).files[`${flyway}/V8__auth.sql`]).toBeDefined();
  });

  it('takes the next goose number', async () => {
    const root = await added('gin-next-pg', { [`${goose}/00002_notes.sql`]: '-- +goose Up\n' });
    expect(read(root, `${goose}/00003_auth.sql`)).toContain('CREATE TABLE users');
    expect(has(root, `${goose}/00002_auth.sql`)).toBe(false);
  });

  it('follows the head of Alembic', async () => {
    const root = await added('fastapi-next-pg', {
      [`${alembic}/0002_notes.py`]: revision('a1', '"0001"'),
      [`${alembic}/0003_side.py`]: revision('b2', '"0001"'),
      [`${alembic}/0004_merge.py`]: revision('c3', '("a1", "b2")'),
    });
    expect(read(root, `${alembic}/auth_sign_in.py`)).toContain('down_revision = "c3"');
  });

  it('reads a merge revision written over several lines', async () => {
    const root = await added('fastapi-next-pg', {
      [`${alembic}/0002_a.py`]: revision('a1', '"0001"'),
      [`${alembic}/0002_b.py`]: revision('b2', '"0001"'),
      [`${alembic}/0003_merge.py`]: revision('c3', '(\n    "a1",\n    "b2",\n)'),
    });
    expect(read(root, `${alembic}/auth_sign_in.py`)).toContain('down_revision = "c3"');
  });

  it('refuses a history of Alembic with two heads', async () => {
    const root = await project({ manifest: preset('fastapi-next-pg', noAuth) });
    write(root, `${alembic}/0002_a.py`, revision('a1', '"0001"'));
    write(root, `${alembic}/0002_b.py`, revision('b2', '"0001"'));
    commit(root);
    await expect(run(root, 'auth', 'self-jwt', { dryRun: true, yes: false })).rejects.toThrow(/a1, b2/);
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

  it.each(['fastapi-next-pg', 'spring-next-pg', 'gin-next-pg'])('[C-UPD-02] [C-UPD-03] update after "add auth" on %s keeps it and renews a tracked file', async (name) => {
    const root = await project({ manifest: preset(name, noAuth) });
    expect(await run(root, 'auth', 'self-jwt', { noBranch: true })).toBe(0);
    commit(root);
    await update({ dir: root, lang: 'en', yes: true });
    expect(status(root)).toBe('');
    const { asOlder } = await import('./update-helpers');
    asOlder(root, 'docker-compose.yml', (current) => current.replace(/\n\s*AUTH_REGISTRATION: .*/, ''));
    commit(root);
    await update({ dir: root, lang: 'en', yes: true });
    expect(read(root, 'docker-compose.yml')).toContain('AUTH_REGISTRATION');
  });

  it.each([
    ['fastapi-next-pg', 'apps/api/pyproject.toml', '"uvicorn[standard]==0.56.0",', '"uvicorn[standard]==0.56.0",\n  "zstandard==0.23.0",', 'zstandard', 'argon2-cffi'],
    ['spring-next-pg', 'apps/api/pom.xml', '<dependencies>', '<dependencies>\n    <dependency>\n      <groupId>org.mine</groupId>\n      <artifactId>mine-lib</artifactId>\n      <version>1.0</version>\n    </dependency>', 'mine-lib', 'bcprov-jdk18on'],
    ['gin-next-pg', 'apps/api/go.mod', '\ntool ', '\nrequire github.com/google/uuid v1.6.0\n\ntool ', 'google/uuid', 'golang-jwt/jwt'],
  ])('[C-ADD-AUTH-13] %s keeps a dependency of the user', async (name, path, at, text, mine, added) => {
    const root = await project({ manifest: preset(name, noAuth) });
    expect(read(root, path)).toContain(at);
    write(root, path, read(root, path).replace(at, text));
    commit(root);
    expect(await run(root, 'auth', 'self-jwt')).toBe(0);
    for (const part of [mine, added]) expect(read(root, path)).toContain(part);
    expect(read(root, path)).not.toContain('<<<<<<<');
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
