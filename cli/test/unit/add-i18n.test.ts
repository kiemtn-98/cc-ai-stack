import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { add, type AddOptions } from '../../src/commands/add';
import { adopt } from '../../src/commands/adopt';
import { update } from '../../src/commands/update';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { listFiles } from '../../src/scaffold/overlay';
import { matchMessages } from '../../src/update/i18n';
import { rewriteImports } from '../../src/update/next-routes';
import { tempDir } from './helpers';
import { fakeGenerate } from './render-matrix';
import { commit, git, gitEnv, has, managedOf, project, read, write } from './update-helpers';

const preset = (name: string, change: (m: Manifest) => void = () => {}) => {
  const manifest = loadPreset(name, { name: 'demo', lang: 'en' }) as Manifest;
  change(manifest);
  return manifest;
};
const BOTH: Manifest['i18n'] = { locales: ['en', 'vi'], defaultLocale: 'en' };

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

const run = (root: string, options: AddOptions = {}) => add({ dir: root, lang: 'en', yes: true, module: 'i18n', id: 'vi', ...options }, fakeGenerate);
const text = () => output.join('\n');
const status = (root: string) => git(root, 'status', '--porcelain', '--untracked-files=all');
const files = (root: string) => listFiles(root).filter((path) => !path.startsWith('.claude-stack/')).sort();
const content = (root: string, path: string) => (path.endsWith('.json') ? JSON.parse(read(root, path)) : read(root, path));

describe('cc-ai-stack add i18n vi', () => {
  it.each(['nest-next-pg', 'fastapi-next-pg', 'nest-react-pg', 'nest-vue-pg', 'nest-nuxt-pg', 'nest-next-expo-pg'])('[AI-02] gives %s the files of a scaffold with two languages', async (name) => {
    const root = await project({ manifest: preset(name) });
    expect(await run(root)).toBe(0);
    expect(git(root, 'branch', '--show-current').trim()).toBe('chore/cc-ai-stack-add-i18n-vi');
    const fresh = await project({ manifest: preset(name, (m) => void (m.i18n = BOTH)) });
    expect(files(root)).toEqual(files(fresh));
    for (const path of files(fresh)) expect({ path, content: content(root, path) }).toEqual({ path, content: content(fresh, path) });
    expect(parse(read(root, '.claude-stack/project.yaml'))).toEqual(parse(read(fresh, '.claude-stack/project.yaml')));
    expect(text()).toContain('pnpm install');
    expect(text()).toContain('move them to src/i18n/messages');
    expect(text()).not.toContain('copied in English');
  });

  it('[AI-03] keeps the keys of the user, copies them in English and lists them', async () => {
    const root = await project({ manifest: preset('nest-react-pg') });
    const path = 'apps/web/src/i18n/messages/en.json';
    const english = JSON.parse(read(root, path));
    english.orders = { title: 'My orders', count: 'You have {count} orders' };
    delete english.items.added;
    write(root, path, `${JSON.stringify(english, null, 2)}\n`);
    commit(root);
    expect(await run(root)).toBe(0);
    const vietnamese = JSON.parse(read(root, 'apps/web/src/i18n/messages/vi.json'));
    expect(JSON.parse(read(root, path))).toEqual(english);
    expect(vietnamese.orders).toEqual(english.orders);
    expect(vietnamese.items).not.toHaveProperty('added');
    expect(vietnamese.items.add).not.toBe(english.items.add);
    expect(text()).toContain('apps/web/src/i18n/messages/vi.json: these keys were copied in English, translate them: orders.title, orders.count');
  });

  it('[AI-04] changes nothing the second time', async () => {
    const root = await project({ manifest: preset('nest-react-pg') });
    await run(root);
    commit(root);
    expect(await run(root)).toBe(0);
    expect(status(root)).toBe('');
    expect(text()).toContain('already enabled');
  });

  it.each([
    ['a Next.js app with a route group', 'nest-next-pg',
      (root: string) => write(root, 'apps/web/src/app/(shop)/page.tsx', 'export default () => null;\n'), /\(shop\)\/page\.tsx/],
    ['a Next.js app with its own proxy', 'nest-next-pg',
      (root: string) => write(root, 'apps/web/src/middleware.ts', 'export function middleware() {}\n'), /apps\/web\/src\/middleware\.ts/],
    ['a project without the place screens read their text from', 'nest-react-pg',
      (root: string) => write(root, 'apps/web/src/i18n/index.ts', 'export const mine = 1;\n'), /apps\/web\/src\/i18n\/index\.ts/],
    ['a project with its own translation library', 'nest-react-pg',
      (root: string) => write(root, 'apps/web/package.json', '{"dependencies":{"react-i18next":"1.0.0"}}\n'), /react-i18next \(apps\/web\)/],
  ] as const)('[AI-04] refuses %s and writes nothing', async (_, name, change, message) => {
    const root = await project({ manifest: preset(name) });
    change(root);
    if (status(root)) commit(root);
    await expect(run(root)).rejects.toThrow(message);
    expect(status(root)).toBe('');
  });

  it('[AI-04] refuses an adopted project', async () => {
    const root = tempDir();
    write(root, 'package.json', '{"name":"theirs"}\n');
    git(root, 'init', '-q', '-b', 'main');
    commit(root);
    await adopt({ dir: root, lang: 'en', level: '1', yes: true, noBranch: true });
    commit(root);
    await expect(run(root)).rejects.toThrow(/adopted project/);
  });

  it('[AI-08] writes nothing on a dry run, and "update" afterwards does not undo it', async () => {
    const root = await project({ manifest: preset('nest-react-pg') });
    expect(await run(root, { dryRun: true })).toBe(0);
    expect(status(root)).toBe('');
    expect(has(root, 'apps/web/src/i18n/messages/vi.json')).toBe(false);
    await run(root);
    commit(root);
    expect(await update({ dir: root, lang: 'en', yes: true, noBranch: true })).toBe(0);
    expect(status(root)).toBe('');
    expect(Object.keys(managedOf(root).files)).toContain('apps/web/src/i18n/messages/vi.json');
  });

  it('says so when the mobile layout has no place for the button', async () => {
    const root = await project({ manifest: preset('nest-next-expo-pg', (m) => void (m.frontend.framework = 'react-vite')) });
    write(root, 'apps/mobile/src/app/_layout.tsx', 'export default function Layout() {}\n');
    commit(root);
    await run(root);
    expect(text()).toContain('has no place for the button');
  });
});

describe('add i18n on a Next.js app with code of its own', () => {
  const APP = 'apps/web/src/app';

  it('[AI-05] moves the pages of the user under [locale] and repairs the imports that break', async () => {
    const root = await project({ manifest: preset('nest-next-pg') });
    const page = [
      "import Link from 'next/link';",
      "import { api } from '../../lib/api';",
      "import { Table } from './table';",
      'export default function Orders() { return <Table api={api} />; }',
      '',
    ].join('\n');
    write(root, `${APP}/orders/page.tsx`, page);
    write(root, `${APP}/orders/table.tsx`, 'export const Table = () => null;\n');
    write(root, `${APP}/orders/table.module.css`, '.row {}\n');
    write(root, `${APP}/api/health/route.ts`, 'export const GET = () => new Response();\n');
    write(root, 'apps/web/src/components/menu.tsx', "import { Table } from '@/app/orders/table';\nimport { x } from '../app/orders/table';\n");
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, `${APP}/[locale]/orders/page.tsx`)).toBe(page.replace("'../../lib/api'", "'../../../lib/api'"));
    expect(has(root, `${APP}/[locale]/orders/table.tsx`)).toBe(true);
    expect(has(root, `${APP}/[locale]/orders/table.module.css`)).toBe(true);
    expect(has(root, `${APP}/orders`)).toBe(false);
    expect(has(root, `${APP}/globals.css`)).toBe(true);
    expect(has(root, `${APP}/api/health/route.ts`)).toBe(true);
    expect(read(root, 'apps/web/src/components/menu.tsx')).toBe(
      "import { Table } from '@/app/[locale]/orders/table';\nimport { x } from '../app/[locale]/orders/table';\n",
    );
    expect(text()).toContain(`use Link from @/i18n/link: apps/web/src/app/[locale]/orders/page.tsx`);
  });

  it('[AI-06] merges an edited layout into the one with the language', async () => {
    const root = await project({ manifest: preset('nest-next-pg') });
    const layout = read(root, `${APP}/layout.tsx`).replace('export const metadata', "export const revalidate = 60;\n\nexport const metadata");
    write(root, `${APP}/layout.tsx`, layout);
    commit(root);
    const code = await run(root);
    const moved = read(root, `${APP}/[locale]/layout.tsx`);
    expect(moved).toContain('export const revalidate = 60;');
    expect(moved).toContain('NextIntlClientProvider');
    expect(has(root, `${APP}/layout.tsx`)).toBe(false);
    expect(code).toBe(moved.includes('<<<<<<<') ? 2 : 0);
  });

  it('does not bring back a page the user deleted', async () => {
    const root = await project({ manifest: preset('nest-next-pg') });
    git(root, 'rm', '-q', `${APP}/page.tsx`);
    commit(root);
    expect(await run(root)).toBe(0);
    expect(has(root, `${APP}/[locale]/page.tsx`)).toBe(false);
  });

  it('[AI-08] shows the moves on a dry run and writes nothing', async () => {
    const root = await project({ manifest: preset('nest-next-pg') });
    expect(await run(root, { dryRun: true })).toBe(0);
    expect(status(root)).toBe('');
    expect(text()).toContain(`${APP}/[locale]/page.tsx`);
    expect(text()).toContain(`${APP}/layout.tsx`);
  });
});

describe('rewriteImports', () => {
  const moved = new Map([['app/a/page.tsx', 'app/[locale]/a/page.tsx'], ['app/a/list.tsx', 'app/[locale]/a/list.tsx'], ['app/b/index.ts', 'app/[locale]/b/index.ts']]);

  it.each([
    ['app/a/page.tsx', "from './list'", "from './list'"],
    ['app/a/page.tsx', "from '../globals.css'", "from '../../globals.css'"],
    ['app/a/page.tsx', "vi.mock('../../lib/api')", "vi.mock('../../../lib/api')"],
    ['app/a/page.tsx', "await import('@/app/b')", "await import('@/app/[locale]/b')"],
    ['lib/x.ts', "from './y'", "from './y'"],
    ['lib/x.ts', "from 'react'", "from 'react'"],
  ])('%s: %s', (file, before, after) => expect(rewriteImports(before, file, moved)).toBe(after));
});

describe('matchMessages', () => {
  it('follows the English keys and keeps a translation only when its variables still match', () => {
    expect(matchMessages({ a: 'x {n}', b: { c: 'y', d: '{k, plural, one {item} other {items}}' } }, { a: 'z', b: { c: 'w', e: 'gone' } })).toEqual({
      messages: { a: 'x {n}', b: { c: 'w', d: '{k, plural, one {item} other {items}}' } },
      missing: ['a', 'b.d'],
    });
  });
});
