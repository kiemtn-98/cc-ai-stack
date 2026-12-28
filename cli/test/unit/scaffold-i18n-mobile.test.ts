// The language pack of the mobile app: it replaces "src/i18n" and configuration, never a screen.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assetUrl, readAsset } from '../../src/assets-dir';
import { writeFiles } from '../../src/fs/writer';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { listFiles } from '../../src/scaffold/overlay';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { planFor, tempDir } from './helpers';

type Languages = Manifest['i18n'];
const BOTH: Languages = { locales: ['vi', 'en'], defaultLocale: 'vi' };

function manifestOf(i18n?: Languages, sentry = false): Manifest {
  const manifest = loadPreset('nest-next-expo-pg', { name: 'demo', lang: 'en' });
  if (sentry) manifest.infra.observability = 'sentry';
  return { ...manifest, ...(i18n ? { i18n: structuredClone(i18n) } : {}) };
}

const fakeGenerate: Generate = async (step, cwd) => {
  mkdirSync(join(cwd, step.app), { recursive: true });
  writeFileSync(join(cwd, step.app, 'package.json'), JSON.stringify({ name: 'generated', scripts: {} }));
};

async function scaffoldOf(manifest: Manifest) {
  const root = tempDir();
  writeFiles(root, projectFiles(manifest));
  await runScaffold(root, manifest, fakeGenerate);
  const read = (path: string) => readFileSync(join(root, path), 'utf8');
  return { read, has: (path: string) => existsSync(join(root, path)), mobile: (path: string) => read(`apps/mobile/${path}`) };
}

const appPlugins = (text: string) => (JSON.parse(text) as { expo: { plugins: unknown[] } }).expo.plugins;
const messages = (pack: string, locale: string) => JSON.parse(readAsset(`stacks/${pack}/overlay/src/i18n/messages/${locale}.json`)) as object;
const entries = (node: object, prefix = ''): [string, string][] =>
  Object.entries(node).flatMap(([key, value]) => (typeof value === 'string' ? [[prefix + key, value] as [string, string]] : entries(value as object, `${prefix}${key}.`)));
const variables = (text: string) => [...text.matchAll(/\{(\w+)/g)].map((match) => match[1]).sort();

describe('the language pack of the mobile app', () => {
  it('is added for a language other than English, after the mobile packs, and no longer listed as missing', () => {
    const { packs, later } = planFor(manifestOf(BOTH, true));
    expect(packs.indexOf('i18n-expo')).toBeGreaterThan(packs.indexOf('sentry-expo'));
    expect(later.join()).not.toContain('i18n');
    expect(planFor(manifestOf()).packs).not.toContain('i18n-expo');
    expect(planFor(manifestOf({ locales: ['en'], defaultLocale: 'en' })).packs).not.toContain('i18n-expo');
  });

  it('[MS-04] adds the button that chooses the language only when there is more than one', async () => {
    const { packs } = planFor(manifestOf(BOTH));
    expect(packs.indexOf('i18n-expo-switch')).toBeGreaterThan(packs.indexOf('i18n-expo'));
    const one = manifestOf({ locales: ['vi'], defaultLocale: 'vi' });
    expect(planFor(one).packs).toContain('i18n-expo');
    expect(planFor(one).packs).not.toContain('i18n-expo-switch');
    const app = await scaffoldOf(one);
    expect(app.mobile('package.json')).not.toContain('async-storage');
    expect(app.mobile('src/i18n/switcher.tsx')).toContain('export const languageOptions = {};');
    const both = await scaffoldOf(manifestOf(BOTH));
    expect(both.mobile('package.json')).toContain('"@react-native-async-storage/async-storage": "2.2.0"');
    expect(JSON.parse(both.mobile('src/i18n/messages/vi.json'))).toHaveProperty('language.device', 'Theo máy');
  });

  it('[I18N-05] writes no screen', () => {
    const files = listFiles(fileURLToPath(assetUrl('stacks/i18n-expo/overlay')));
    expect(files.filter((path) => !/^src[/\\]i18n[/\\]/.test(path))).toEqual([]);
  });

  it('[I18N-06] has the same keys and variables in Vietnamese as the mobile app', () => {
    const [en, vi] = [entries(messages('ts-expo', 'en')), entries(messages('i18n-expo', 'vi'))];
    expect(vi.map(([key]) => key)).toEqual(en.map(([key]) => key));
    expect(vi.map(([, text]) => variables(text))).toEqual(en.map(([, text]) => variables(text)));
    expect(vi.filter(([, text]) => !text.trim())).toEqual([]);
  });

  it.each(['i18n-nextjs', 'i18n-react-vite', 'i18n-vue-vite', 'i18n-nuxt', 'i18n-expo'])('[I18N-06] the project of %s checks its own languages against each other', (pack) => {
    expect(readAsset(`stacks/${pack}/overlay/src/i18n/messages.test.ts`)).toContain('toEqual(shape(en))');
  });

  it('adds the libraries, the languages of the operating system and the README section', async () => {
    const app = await scaffoldOf(manifestOf(BOTH));
    expect(Object.keys((JSON.parse(app.mobile('package.json')) as { dependencies: object }).dependencies)).toEqual(
      expect.arrayContaining(['expo-localization', 'use-intl', '@formatjs/intl-pluralrules']),
    );
    expect(appPlugins(app.mobile('app.json'))).toContainEqual(['expo-localization', { supportedLocales: ['vi', 'en'] }]);
    expect(app.mobile('src/i18n/config.ts')).toContain("'vi,en'.split");
    expect(app.mobile('README.md')).toContain('## Languages');
    expect(app.has('apps/mobile/src/i18n/messages/en.json')).toBe(true);
  });

  it('offers the choice of a language in the README only when there are two', async () => {
    const only = await scaffoldOf(manifestOf({ locales: ['vi'], defaultLocale: 'vi' }));
    expect(only.mobile('README.md')).toContain('## Languages');
    expect(only.mobile('README.md')).not.toContain('choose the language');
    expect((await scaffoldOf(manifestOf(BOTH))).mobile('README.md')).toContain('choose the language');
  });

  it('[I18N-04] leaves an app without languages as it was', async () => {
    const app = await scaffoldOf(manifestOf());
    expect(app.mobile('app.json')).not.toContain('localization');
    expect(app.mobile('jest.config.js')).not.toMatch(/use-intl|setupFiles|transformIgnorePatterns/);
    expect(app.mobile('README.md')).not.toContain('## Languages');
    expect(app.mobile('package.json')).not.toContain('use-intl');
  });

  it.each([
    ['without Sentry', false, "'@sentry/react-native|use-intl|"],
    ['with Sentry', true, "'@sentry/|use-intl|"],
  ])('lets Jest compile the ES modules of the libraries, %s', async (_, sentry, replacement) => {
    const config = (await scaffoldOf(manifestOf(BOTH, sentry))).mobile('jest.config.js');
    expect(config).toContain("const { transformIgnorePatterns } = require('jest-expo/jest-preset');");
    expect(config).toContain(replacement);
    expect(config).toContain("setupFiles: ['<rootDir>/src/i18n/test-setup.ts']");
    expect(config.match(/transformIgnorePatterns:/g)).toHaveLength(1);
  });

  it('[I18N-07] the tests of the screen read the texts from the messages, so they pass in any default language', () => {
    const test = readAsset('stacks/ts-expo/overlay/src/items/items-screen.test.tsx');
    for (const [, text] of entries(messages('ts-expo', 'en'))) expect(test).not.toContain(`'${text}'`);
  });

  it('names the languages and where the texts are in CLAUDE.md', () => {
    const claude = (i18n?: Languages) => String(projectFiles(manifestOf(i18n)).find((file) => file.path === 'CLAUDE.md')!.content);
    expect(claude(BOTH)).toContain('- **App languages:** vi, en (default: vi)');
    expect(claude()).not.toContain('App languages');
  });
});
