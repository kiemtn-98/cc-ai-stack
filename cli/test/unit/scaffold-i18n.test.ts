// Screens get their text from "src/i18n" of each app, so a language pack only has to replace that directory.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { assetUrl, readAsset } from '../../src/assets-dir';
import { writeFiles } from '../../src/fs/writer';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { listFiles } from '../../src/scaffold/overlay';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { MOBILES, WEBS } from '../../src/scaffold/stacks';
import { tempDir } from './helpers';

const overlay = (pack: string) => fileURLToPath(assetUrl(`stacks/${pack}/overlay`));

// Each app with the packs that write its screens. "components/ui" holds copies of library components.
const APPS = {
  react: ['web-common', 'ts-nextjs', 'ts-react-vite', 'forms-react', 'sentry-nextjs', 'sentry-react-vite', 'i18n-nextjs', 'i18n-react-vite'],
  vue: ['web-common-vue', 'ts-vue-vite', 'ts-nuxt', 'forms-vue', 'sentry-vue', 'sentry-nuxt', 'i18n-vue-vite', 'i18n-nuxt'],
  expo: ['ts-expo', 'sentry-expo', 'i18n-expo', 'i18n-expo-switch'],
};

const sources = (pack: string) =>
  listFiles(overlay(pack))
    .map((path) => path.split(sep).join('/'))
    .filter((path) => /\.(tsx?|vue)$/.test(path) && !/\.test\.|^e2e\/|components\/ui\//.test(path))
    .map((path) => ({ path: `${pack}/${path}`, code: readFileSync(join(overlay(pack), path), 'utf8') }));

const hasWords = (text: string) => /\p{L}/u.test(text.replace(/__[A-Z_]+__/g, '').replace(/&[a-z]+;/g, ''));
const TEXT_ATTRIBUTES = ['placeholder', 'aria-label', 'accessibilityLabel', 'alt', 'title', 'label', 'description'];
const isKey = (text: string) => /^[a-z][A-Za-z]*\.[A-Za-z]+$/.test(text);

/** Text a visitor would read, written in the code of a script or a React screen. */
function scriptText(code: string, name: string): string[] {
  const found: string[] = [];
  const file = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true, name.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  // Literals shown by an expression: the branches of a condition, not the arguments of a call such as t('key').
  const literals = (node: ts.Expression): string[] => {
    if (ts.isStringLiteralLike(node)) return [node.text];
    if (ts.isTemplateExpression(node)) return [node.head.text, ...node.templateSpans.map((span) => span.literal.text)];
    if (ts.isConditionalExpression(node)) return [...literals(node.whenTrue), ...literals(node.whenFalse)];
    if (ts.isBinaryExpression(node)) return literals(node.right);
    if (ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node)) return literals(node.expression);
    return [];
  };
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) found.push(node.text);
    if (ts.isJsxExpression(node) && node.expression && !ts.isJsxAttribute(node.parent)) found.push(...literals(node.expression));
    if (ts.isJsxAttribute(node) && TEXT_ATTRIBUTES.includes(node.name.getText()) && node.initializer) {
      const value = ts.isJsxExpression(node.initializer) ? node.initializer.expression : node.initializer;
      // The title of AppShell is the name of the project.
      if (value) found.push(...literals(value));
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const [target, method] = [node.expression.expression.getText(), node.expression.name.text];
      if (target === 'toast' || target === 'Alert') found.push(...node.arguments.flatMap(literals));
      // Messages of a form schema, where a key is expected.
      if (['min', 'max', 'refine', 'email'].includes(method)) found.push(...node.arguments.flatMap(literals).filter((text) => !isKey(text)));
    }
    // Options objects: { title: '…' } of a navigator, { message: '…' } of a schema.
    if (ts.isPropertyAssignment(node) && ['title', 'label', 'placeholder', 'message'].includes(node.name.getText())) {
      found.push(...literals(node.initializer).filter((text) => !isKey(text)));
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found.map((text) => text.trim()).filter(hasWords);
}

function vueText(code: string, name: string): string[] {
  const script = [...code.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((match) => match[1]!).join('\n');
  const template = (/<template>([\s\S]*)<\/template>/.exec(code)?.[1] ?? '').replace(/<!--[\s\S]*?-->/g, '');
  const tag = /<\/?[\w.-]+(?:\s+[^\s=<>/"]+(?:="[^"]*")?)*\s*\/?>/g;
  // What is left of an expression, once the calls of "t" are gone, are the literals it shows.
  const shown = (expression: string) =>
    [...expression.replace(/\bt\(\s*'[^']*'[^)]*\)/g, '').matchAll(/'([^']*)'|"([^"]*)"|`([^`]*)`/g)].map((match) =>
      (match[1] ?? match[2] ?? match[3]!).replace(/\$\{[^}]*\}/g, ''),
    );
  const text = template.replace(tag, '\n').replace(/\{\{([\s\S]*?)\}\}/g, (_, expression: string) => shown(expression).join('\n'));
  const bound = [...template.matchAll(/\s(?::|v-bind:)([\w-]+)="([^"]*)"/g)].filter((match) => TEXT_ATTRIBUTES.includes(match[1]!)).flatMap((match) => shown(match[2]!));
  const attributes = [...template.matchAll(/\s([\w-]+)="([^"]*)"/g)].filter((match) => TEXT_ATTRIBUTES.includes(match[1]!)).map((match) => match[2]!);
  return [...scriptText(script, `${name}.ts`), ...[...text.split('\n'), ...attributes, ...bound].map((line) => line.trim()).filter(hasWords)];
}

const hardcoded = ({ path, code }: { path: string; code: string }) => (path.endsWith('.vue') ? vueText(code, path) : scriptText(code, path));

const keys = (messages: object, prefix = ''): string[] =>
  Object.entries(messages).flatMap(([key, value]) => (typeof value === 'string' ? [prefix + key] : keys(value as object, `${prefix}${key}.`)));

const COMMON = { react: 'web-common', vue: 'web-common-vue', expo: 'ts-expo' };
const messagesOf = (app: keyof typeof APPS) => JSON.parse(readAsset(`stacks/${COMMON[app]}/overlay/src/i18n/messages/en.json`)) as object;

describe('[I18N-07] no screen holds its own text', () => {
  it('finds text where it is', () => {
    expect(hardcoded({ path: 'a.tsx', code: `const A = () => <p title="Hint">Hello {x ? 'Yes' : t('a.b')}</p>;` })).toEqual(['Hint', 'Hello', 'Yes']);
    expect(hardcoded({ path: 'a.tsx', code: `toast.success('Saved.'); z.string().min(1, 'Enter it.');` })).toEqual(['Saved.', 'Enter it.']);
    expect(hardcoded({ path: 'a.vue', code: `<template><b alt="Logo">Hi {{ busy ? 'Wait' : t('a.b') }}</b></template>` })).toEqual(['Hi Wait', 'Logo']);
  });

  it.each([
    ['a.vue', `<template><input :placeholder="'Search'" /></template>`, 'Search'],
    ['a.vue', `<template><p>{{ "Hello" }}</p></template>`, 'Hello'],
    ['a.vue', '<template><p>{{ `Hello ${name}` }}</p></template>', 'Hello'],
    ['a.tsx', `const A = () => <p>{ok && (busy ? 'Wait' : 'Go')}</p>;`, 'Wait'],
    ['a.tsx', `Alert.alert('Delete it?');`, 'Delete it?'],
    ['a.tsx', `const A = () => <Stack screenOptions={{ title: 'Settings page' }} />;`, 'Settings page'],
    ['a.tsx', `const A = () => <Card description="Your plan" />;`, 'Your plan'],
    ['a.ts', `z.string().min(1, 'Required');`, 'Required'],
    ['a.ts', `z.string().min(1, { message: 'Enter it.' });`, 'Enter it.'],
  ])('finds it in %s: %s', (path, code, text) => {
    expect(hardcoded({ path, code })).toContain(text);
  });

  it('leaves keys alone', () => {
    expect(hardcoded({ path: 'a.ts', code: `z.string().min(1, 'form.titleRequired' satisfies MessageKey);` })).toEqual([]);
    expect(hardcoded({ path: 'a.vue', code: `<template><input :placeholder="t('items.newItem')" :class="{ 'text-red': bad }" /></template>` })).toEqual([]);
  });

  it.each(Object.values(APPS).flat())('%s', (pack) => {
    expect(sources(pack).flatMap((file) => hardcoded(file).map((text) => `${file.path}: ${text}`))).toEqual([]);
  });

  it('covers the common pack of every web and mobile stack', () => {
    const covered = Object.values(APPS).flat();
    for (const web of Object.values(WEBS)) expect(covered).toEqual(expect.arrayContaining([web.pack, web.common, web.forms.pack, web.sentry.pack, web.i18n.pack]));
    for (const mobile of Object.values(MOBILES)) expect(covered).toEqual(expect.arrayContaining([mobile.pack, mobile.sentry.pack, mobile.i18n.pack]));
  });
});

describe('[I18N-18] the messages', () => {
  it.each(Object.keys(APPS) as (keyof typeof APPS)[])('%s: every key a screen asks for exists, and none is left over', (app) => {
    const known = keys(messagesOf(app));
    const code = APPS[app].flatMap(sources).map((file) => file.code).join('\n');
    const asked = [...code.matchAll(/(?:\bt\(|messages\.)\s*'?((?:common|error|notFound|items|form)\.[A-Za-z]+)/g)].map((match) => match[1]!);
    // Schemas hold keys as plain strings, which the form translates.
    const inSchemas = [...code.matchAll(/'(form\.[A-Za-z]+)'/g)].map((match) => match[1]!);
    expect([...new Set([...asked, ...inSchemas])].sort()).toEqual(known.sort());
  });
});

const fakeGenerate: Generate = async (step, cwd) => {
  mkdirSync(join(cwd, step.app), { recursive: true });
  writeFileSync(join(cwd, step.app, 'package.json'), JSON.stringify({ name: 'generated', scripts: {} }));
};

describe('[I18N-04] a project without a choice of languages', () => {
  it.each(Object.keys(WEBS))('%s with mobile: English messages in each app and no library for them', async (framework) => {
    const manifest = loadPreset('nest-next-expo-pg', { name: 'demo', lang: 'en' });
    manifest.frontend.framework = framework as Manifest['frontend']['framework'];
    manifest.frontend.forms = WEBS[framework]!.forms.id as Manifest['frontend']['forms'];
    const root = tempDir();
    writeFiles(root, projectFiles(manifest));
    await runScaffold(root, manifest, fakeGenerate);
    for (const app of ['web', 'mobile']) {
      const read = (path: string) => readFileSync(join(root, 'apps', app, path), 'utf8');
      expect(JSON.parse(read('src/i18n/messages/en.json')).items.add).toBe('Add');
      expect(read('src/i18n/index.ts')).toContain('useT');
      expect(read('package.json')).not.toMatch(/next-intl|use-intl|vue-i18n|nuxtjs\/i18n|expo-localization/);
    }
  });
});

// A key that is not there, such as a sentence written in a schema, must not break the screen that shows it.
describe.each(Object.values(COMMON))('[I18N-19] translate of %s', (pack) => {
  it('answers the key itself when there is no such message', () => {
    // Transpiled here: an import would read the tsconfig of the pack, which needs the packages of the app.
    const { outputText } = ts.transpileModule(readAsset(`stacks/${pack}/overlay/src/i18n/index.ts`), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    });
    const module = { exports: {} as { translate: (key: string) => string } };
    const load = () => JSON.parse(readAsset(`stacks/${pack}/overlay/src/i18n/messages/en.json`)) as object;
    new Function('module', 'exports', 'require', outputText)(module, module.exports, load);
    const { translate } = module.exports;
    expect(translate('items.add')).toBe('Add');
    for (const key of ['Invalid email address', 'items.nope', 'nope.nope', 'items']) expect(translate(key)).toBe(key);
  });
});

// error.vue takes the place of app.vue, so each of them has to set the language of the page.
describe('[I18N-08] Nuxt: the language of the page', () => {
  it.each(['app.vue', 'error.vue'])('%s sets it from src/i18n', (file) => {
    expect(readAsset(`stacks/ts-nuxt/overlay/app/${file}`)).toContain('useHead(documentHead());');
  });
});
