// The web language packs: they replace "src/i18n" and configuration, never a screen.
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assetUrl, readAsset } from '../../src/assets-dir';
import { writeFiles } from '../../src/fs/writer';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { listFiles, type Pack } from '../../src/scaffold/overlay';
import { planScaffold } from '../../src/scaffold/plan';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { WEBS } from '../../src/scaffold/stacks';
import { tempDir } from './helpers';

const FRAMEWORKS = Object.keys(WEBS);
const BOTH = { locales: ['vi', 'en'], defaultLocale: 'vi' } as const;

function manifestOf(framework: string, i18n?: Manifest['i18n'], options: { sentry?: boolean; mobile?: boolean } = {}): Manifest {
  const manifest = loadPreset(options.mobile ? 'nest-next-expo-pg' : 'nest-next-pg', { name: 'demo', lang: 'en' });
  manifest.frontend.framework = framework as Manifest['frontend']['framework'];
  manifest.frontend.forms = WEBS[framework]!.forms.id as Manifest['frontend']['forms'];
  if (!WEBS[framework]!.shadcn) manifest.frontend.ui = ['tailwind'];
  if (options.sentry) manifest.infra.observability = 'sentry';
  return { ...manifest, ...(i18n ? { i18n: structuredClone(i18n) as Manifest['i18n'] } : {}) };
}

// What the generators leave behind, as far as the packs care.
const fakeGenerate: Generate = async (step, cwd) => {
  mkdirSync(join(cwd, step.app), { recursive: true });
  writeFileSync(join(cwd, step.app, 'package.json'), JSON.stringify({ name: 'generated', scripts: {} }));
};

async function scaffoldOf(manifest: Manifest) {
  const root = tempDir();
  writeFiles(root, projectFiles(manifest));
  await runScaffold(root, manifest, fakeGenerate);
  const web = join(root, 'apps/web');
  return {
    web,
    read: (path: string) => readFileSync(join(web, path), 'utf8'),
    has: (path: string) => existsSync(join(web, path)),
    files: () => listFiles(web).map((path) => path.split(sep).join('/')),
  };
}

const overlayDir = (pack: string) => fileURLToPath(assetUrl(`stacks/${pack}/overlay`));
const overlayFiles = (pack: string) => listFiles(overlayDir(pack)).map((path) => path.split(sep).join('/'));
const packOf = (name: string) => JSON.parse(readAsset(`stacks/${name}/pack.json`)) as Pack;

const messagesFile = (pack: string, locale: string) => JSON.parse(readAsset(`stacks/${pack}/overlay/src/i18n/messages/${locale}.json`)) as object;
const entries = (messages: object, prefix = ''): [string, string][] =>
  Object.entries(messages).flatMap(([key, value]) => (typeof value === 'string' ? [[prefix + key, value] as [string, string]] : entries(value as object, `${prefix}${key}.`)));

describe('the language pack of each web stack', () => {
  it.each(FRAMEWORKS)('%s: is added only when languages are chosen', (framework) => {
    const without = planScaffold(manifestOf(framework)).packs;
    const withTwo = planScaffold(manifestOf(framework, BOTH as never, { sentry: true })).packs;
    expect(without).not.toContain(`i18n-${framework}`);
    expect(withTwo).toContain(`i18n-${framework}`);
  });

  it.each(['vi', 'en'] as const)('[I18N-14] is added for %s alone too, and not for English alone', (locale) => {
    const packs = planScaffold(manifestOf('nextjs', { locales: [locale], defaultLocale: locale })).packs;
    expect(packs.includes('i18n-nextjs')).toBe(locale !== 'en');
  });

  it('lists the mobile app as not done yet', () => {
    expect(planScaffold(manifestOf('nextjs', BOTH as never, { mobile: true })).later).toContain('i18n (mobile): vi, en');
    expect(planScaffold(manifestOf('nextjs', BOTH as never)).later.join()).not.toContain('i18n');
  });
});

describe.each(FRAMEWORKS)('[I18N-05] i18n-%s writes no screen', (framework) => {
  it('adds only translations, wiring and tests of them', () => {
    const screens = /(^|\/)(items|components)\/|(page|not-found|error|global-error|error-fallback)\.tsx$|(^|\/)(App|app|error|index)\.vue$/;
    // "[...rest]" holds no text: it only calls "not found".
    expect(overlayFiles(`i18n-${framework}`).filter((path) => screens.test(path) && !path.includes('[...rest]'))).toEqual([]);
  });
});

describe('[I18N-06] the translations', () => {
  const common = (framework: string) => WEBS[framework]!.common;

  it.each(FRAMEWORKS)('%s: vi has the keys and the variables of en, and nothing empty', (framework) => {
    const en = entries(messagesFile(common(framework), 'en'));
    const vi = entries(messagesFile(`i18n-${framework}`, 'vi'));
    const variables = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    expect(vi.map(([key]) => key)).toEqual(en.map(([key]) => key));
    for (const [index, [key, text]] of vi.entries()) {
      expect(text.trim(), key).not.toBe('');
      expect(variables(text), key).toEqual(variables(en[index]![1]));
      // Sentences go into single-quoted strings of the browser tests.
      expect(text, key).not.toMatch(/['\\]/);
    }
  });

  it('keeps the frameworks of one library in step', () => {
    expect(messagesFile('i18n-nextjs', 'vi')).toEqual(messagesFile('i18n-react-vite', 'vi'));
    expect(messagesFile('i18n-vue-vite', 'vi')).toEqual(messagesFile('i18n-nuxt', 'vi'));
  });

  // Browser tests find a button by the start or any part of its name.
  it.each(FRAMEWORKS)('%s: the name of the add button is in no other button', (framework) => {
    const vi = messagesFile(`i18n-${framework}`, 'vi') as { items: { add: string; loadMore: string }; error: { retry: string } };
    for (const other of [vi.items.loadMore, vi.error.retry]) expect(other.toLowerCase()).not.toContain(vi.items.add.toLowerCase());
  });
});

describe.each(FRAMEWORKS)('%s generated with two languages', (framework) => {
  it('has both translations, the library and the chosen default', async () => {
    const app = await scaffoldOf(manifestOf(framework, BOTH as never));
    expect(app.has('src/i18n/messages/en.json') && app.has('src/i18n/messages/vi.json')).toBe(true);
    expect(app.read('package.json')).toMatch(/next-intl|use-intl|vue-i18n/);
    expect(app.read('src/i18n/config.ts')).toContain("'vi,en'");
    expect(app.read('src/i18n/config.ts')).toContain("defaultLocale = 'vi'");
  });

  it('[I18N-08] asks the browser tests for Vietnamese text', async () => {
    const app = await scaffoldOf(manifestOf(framework, BOTH as never));
    const smoke = app.read('e2e/smoke.spec.ts');
    expect(smoke).toContain("getByLabel('Mục mới')");
    expect(smoke).toContain("name: 'Thêm'");
    expect(app.read('e2e/forms.spec.ts')).toContain('Nhập tiêu đề.');
    expect(app.read('playwright.config.ts')).toContain("locale: 'vi-VN'");
    expect(app.has('e2e/i18n.spec.ts')).toBe(true);
  });

  it('[I18N-08] keeps English text in the browser tests when English is the default', async () => {
    const app = await scaffoldOf(manifestOf(framework, { locales: ['vi', 'en'], defaultLocale: 'en' }));
    expect(app.read('e2e/smoke.spec.ts')).toContain("getByLabel('New item')");
    expect(app.read('playwright.config.ts')).toContain("locale: 'en-US'");
  });
});

describe.each(FRAMEWORKS)('[I18N-04] %s generated without languages', (framework) => {
  it('keeps English browser tests and sets no language of the browser', async () => {
    const app = await scaffoldOf(manifestOf(framework));
    expect(app.read('e2e/smoke.spec.ts')).toContain("getByLabel('New item')");
    expect(app.read('playwright.config.ts')).not.toContain('locale');
    expect(app.has('e2e/i18n.spec.ts') || app.has('src/i18n/messages/vi.json') || app.has('src/proxy.ts')).toBe(false);
  });
});

describe('Next.js with languages', () => {
  // A moved page is one folder deeper: a relative import of it would point nowhere.
  it.each(Object.entries((packOf('i18n-nextjs') as { move: Record<string, string> }).move))('%s can be moved', (from) => {
    expect(readAsset(`stacks/ts-nextjs/overlay/${from}`)).not.toMatch(/from '\.\.\//);
  });

  it('moves the pages under [locale] and adds the proxy', async () => {
    const app = await scaffoldOf(manifestOf('nextjs', BOTH as never, { sentry: true }));
    for (const page of ['layout.tsx', 'page.tsx', 'error.tsx', 'error.test.tsx', 'not-found.tsx', '[...rest]/page.tsx']) {
      expect(app.has(`src/app/[locale]/${page}`), page).toBe(true);
    }
    for (const page of ['layout.tsx', 'page.tsx', 'error.tsx', 'not-found.tsx']) expect(app.has(`src/app/${page}`), page).toBe(false);
    expect(app.has('src/app/global-error.tsx')).toBe(true);
    // [I18N-11] /api and files are not the business of the proxy.
    expect(app.read('src/proxy.ts')).toContain("matcher: '");
    expect(readFileSync(join(app.web, '../../pnpm-workspace.yaml'), 'utf8')).toContain("'@swc/core': false");
  });
});

// Next.js reads the matcher as a pattern of the whole path.
describe('[I18N-11] the matcher of the Next.js proxy', () => {
  const source = /matcher: '(.+)'/.exec(readAsset('stacks/i18n-nextjs/overlay/src/proxy.ts'))![1]!.replaceAll('\\\\', '\\');
  const matches = (path: string) => new RegExp(`^${source}$`).test(path);

  it.each(['/', '/en', '/api-keys', '/apiary', '/en/api-keys', '/_nextgen'])('takes the page %s', (path) => {
    expect(matches(path)).toBe(true);
  });

  it.each(['/api', '/api/items', '/_next/static/a.js', '/_vercel/x', '/robots.txt'])('leaves %s alone', (path) => {
    expect(matches(path)).toBe(false);
  });
});

// A language pack that rewrites a configuration file must not lose what the base one gains later.
describe('configuration the language packs rewrite', () => {
  const lines = (pack: string, path: string) =>
    readFileSync(join(overlayDir(pack), path), 'utf8').split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('//'));

  it.each([
    ['nextjs', 'ts-nextjs', 'next.config.ts'],
    ['nextjs', 'web-common', 'vitest.config.mts'],
    ['nuxt', 'ts-nuxt', 'nuxt.config.ts'],
    ['nuxt', 'ts-nuxt', 'eslint.config.mjs'],
    ['vue-vite', 'ts-vue-vite', 'eslint.config.ts'],
  ])('i18n-%s keeps every line of %s/%s', (framework, base, path) => {
    const own = lines(`i18n-${framework}`, path);
    // The line that is wrapped or extended on purpose.
    const changed = ['export default nextConfig;'];
    expect(lines(base, path).filter((line) => !own.includes(line) && !changed.includes(line))).toEqual([]);
  });

  it('the layout under [locale] keeps every line of the layout it takes the place of', () => {
    const own = lines('i18n-nextjs', 'src/app/[locale]/layout.tsx');
    // The lines that say which language: written differently under "[locale]".
    const changed = ["import { locale } from '@/i18n';", "import './globals.css';", 'export default function RootLayout({ children }: { children: React.ReactNode }) {'];
    expect(lines('ts-nextjs', 'src/app/layout.tsx').filter((line) => !own.includes(line) && !changed.includes(line))).toEqual([]);
  });

  it('every page a language pack moves exists in the base packs', () => {
    const base = ['web-common', 'web-common-vue', 'ts-nextjs', 'ts-react-vite', 'ts-vue-vite', 'ts-nuxt'];
    const known = new Set(base.flatMap((pack) => overlayFiles(pack)));
    for (const framework of FRAMEWORKS) {
      for (const path of Object.keys((packOf(`i18n-${framework}`) as { move?: Record<string, string> }).move ?? {})) expect(known).toContain(path);
    }
    expect(readdirSync(overlayDir('i18n-nextjs')).length).toBeGreaterThan(0);
  });
});
