// The screens of the mobile app: one place for the colors, every text in every language, and "update" stays away.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assetUrl, readAsset } from '../../src/assets-dir';
import { loadPreset } from '../../src/presets';
import { listFiles, type Pack } from '../../src/scaffold/overlay';
import { planScaffold } from '../../src/scaffold/plan';
import { MOBILES } from '../../src/scaffold/stacks';
import { renderManaged } from '../../src/update/render';

const PACKS = ['ts-expo', 'auth-expo', 'sentry-expo', 'i18n-expo', 'i18n-expo-switch', 'forms-expo'];
const sources = (pack: string) => {
  const root = fileURLToPath(assetUrl(`stacks/${pack}/overlay`));
  return existsSync(join(root, 'src'))
    ? listFiles(join(root, 'src'))
        .map((path) => path.replaceAll('\\', '/'))
        .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path))
        .map((path) => ({ path: `${pack}/src/${path}`, text: readFileSync(join(root, 'src', path), 'utf8') }))
    : [];
};
const keys = (node: object, prefix = ''): string[] =>
  Object.entries(node).flatMap(([key, value]) => (typeof value === 'string' ? [prefix + key] : keys(value as object, `${prefix}${key}.`)));
const packOf = (name: string) => JSON.parse(readAsset(`stacks/${name}/pack.json`)) as Pack;
const messagesOf = (locale: 'en' | 'vi') => {
  const app = JSON.parse(readAsset(`stacks/${locale === 'en' ? 'ts' : 'i18n'}-expo/overlay/src/i18n/messages/${locale}.json`)) as object;
  return keys(Object.assign({}, app, ...['auth-expo', 'forms-expo'].map((name) => packOf(name).json![`src/i18n/messages/${locale}.json`])));
};

describe('the screens of the mobile app', () => {
  it('[MUI-05] write no color outside theme.ts', () => {
    const colored = PACKS.flatMap(sources)
      .filter(({ path }) => path !== 'ts-expo/src/theme.ts')
      .filter(({ text }) => /['"`](#[0-9a-f]{3,8}|(rgb|hsl)a?\(.*)['"`]|[cC]olor: ['"]/i.test(text))
      .map(({ path }) => path);
    expect(colored).toEqual([]);
  });

  it('[MUI-14] have the same messages in every language, and use each of them', () => {
    expect(messagesOf('vi')).toEqual(messagesOf('en'));
    const code = PACKS.flatMap(sources).map(({ text }) => text).join('\n');
    expect(messagesOf('en').filter((key) => !code.includes(`'${key}'`))).toEqual([]);
  });

  it('[MUI-09] report the errors of the error screen to Sentry when the project has it', () => {
    expect(readAsset('stacks/ts-expo/overlay/src/report-error.ts')).not.toContain('@sentry');
    expect(readAsset('stacks/sentry-expo/overlay/src/report-error.ts')).toContain('Sentry.captureException(error)');
  });

  it('[MUI-15] ask for every component before adding sign-in to an app', () => {
    const needed = MOBILES.expo!.auth!.foundation.map(([path]) => path);
    const gate = readAsset('stacks/auth-expo/overlay/src/auth/gate.tsx');
    for (const [, name] of gate.matchAll(/from '\.\.\/(components\/ui\/[a-z]+|theme)'/g)) {
      expect(needed).toContainEqual(expect.stringMatching(`apps/mobile/src/${name}\\.tsx?$`));
    }
    // Each of them comes with the app, so "add auth" accepts what "scaffold" made.
    for (const path of needed) expect(existsSync(fileURLToPath(assetUrl(`stacks/ts-expo/overlay/${path.replace('apps/mobile/', '')}`))), path).toBe(true);
  });

  it('[MUI-04] [MUI-08] wire the theme and the error screen into the layout', () => {
    const layout = readAsset('stacks/ts-expo/overlay/src/app/_layout.tsx');
    expect(layout).toContain('<ThemeProvider value={useNavigationTheme()}>');
    expect(layout).toContain("export { ErrorScreen as ErrorBoundary } from '../components/error-screen';");
  });

  it('[MFM-04] validate with the same schema as the web app', () => {
    const schema = 'overlay/src/items/schema.ts';
    expect(readAsset(`stacks/forms-expo/${schema}`)).toBe(readAsset(`stacks/forms-react/${schema}`));
    for (const locale of ['en', 'vi']) {
      const web = readAsset(`stacks/${locale === 'en' ? 'web-common' : 'i18n-react-vite'}/overlay/src/i18n/messages/${locale}.json`);
      expect(packOf('forms-expo').json![`src/i18n/messages/${locale}.json`]!.form).toEqual((JSON.parse(web) as { form: object }).form);
    }
  });

  it.each([
    ['nest-next-expo-pg', 'react-hook-form', true],
    // The app is React Native whatever the web app is written in.
    ['nest-vue-pg', 'tanstack-form', true],
    ['nest-next-expo-pg', 'none', false],
    ['nest-next-expo-pg', 'auto', false],
  ])('[MFM-05] %s with forms: %s has the form pack: %s', (preset, forms, expected) => {
    const manifest = loadPreset(preset, { name: 'demo', lang: 'en' });
    manifest.mobile = 'expo';
    manifest.frontend.forms = forms as typeof manifest.frontend.forms;
    const { packs } = planScaffold(manifest, { built: ['auth'] });
    expect(packs.includes('forms-expo')).toBe(expected);
    // It replaces the plain form of the app.
    if (expected) expect(packs.indexOf('forms-expo')).toBeGreaterThan(packs.indexOf('ts-expo'));
  });

  it('[MFM-05] adds the texts of the form to every language', () => {
    const manifest = loadPreset('nest-next-expo-pg', { name: 'demo', lang: 'en' });
    manifest.i18n = { locales: ['vi', 'en'], defaultLocale: 'vi' };
    const files = renderManaged(manifest, { code: true, built: ['auth'] });
    for (const locale of ['en', 'vi']) {
      const messages = String(files.find(({ path }) => path === `apps/mobile/src/i18n/messages/${locale}.json`)!.content);
      expect(Object.keys((JSON.parse(messages) as { form: object }).form)).toEqual(['titleRequired', 'titleTooLong', 'titleNul']);
    }
  });

  it('[MUI-16] leave the code of the app alone on "update"', () => {
    const manifest = loadPreset('nest-next-expo-pg', { name: 'demo', lang: 'en' });
    // "update" rewrites tracked files only.
    const rewritten = renderManaged(manifest, { code: true, built: ['auth'] }).filter(({ ownership }) => ownership === 'tracked');
    expect(rewritten.filter(({ path }) => path.startsWith('apps/mobile/src/'))).toEqual([]);
  });
});
