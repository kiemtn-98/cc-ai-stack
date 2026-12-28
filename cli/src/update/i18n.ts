// What "add i18n" needs beyond the difference between two renders: whether the project can take it, and the
// messages of the new language, which have to follow the English ones of the user.
import { readText } from '../fs/writer';
import type { Manifest } from '../manifest/schema';

export const messagesOf = (app: string, locale: string): string => `${app}/src/i18n/messages/${locale}.json`;

export const appsOf = (manifest: Manifest): string[] => ['apps/web', ...(manifest.mobile === 'expo' ? ['apps/mobile'] : [])];

const LIBRARIES = /^(next-intl|react-intl|react-i18next|i18next|vue-i18n|@nuxtjs\/i18n|use-intl|svelte-i18n|@lingui\/.+)$/;

/** Screens read their text from "src/i18n"; without it a second language changes nothing on screen. */
export function missingSeam(root: string, manifest: Manifest): string[] {
  return appsOf(manifest).flatMap((app) => {
    const index = `${app}/src/i18n/index.ts`;
    const missing = readText(root, index)?.includes('useT') ? [] : [index];
    return readText(root, messagesOf(app, 'en')) === undefined ? [...missing, messagesOf(app, 'en')] : missing;
  });
}

/** A translation library the project already has: a second one would fight with it. */
export function ownLibraries(root: string, manifest: Manifest): string[] {
  return appsOf(manifest).flatMap((app) => {
    const text = readText(root, `${app}/package.json`);
    if (text === undefined) return [];
    let data: { dependencies?: object; devDependencies?: object };
    try {
      data = JSON.parse(text) as typeof data;
    } catch {
      // Reading the same file for the package changes reports what is wrong with it.
      return [];
    }
    return Object.keys({ ...data.dependencies, ...data.devDependencies }).filter((name) => LIBRARIES.test(name)).map((name) => `${name} (${app})`);
  });
}

type Messages = { [key: string]: string | Messages };

// The names a text expects, such as "{name}"; the same rule as the test of the generated project.
const variables = (text: string): string =>
  [...new Set([...text.matchAll(/(?<!(?:zero|one|two|few|many|other|=\d+)\s*)\{\s*(\w+)/g)].map((match) => match[1]))].sort().join();

/** The translation with exactly the keys of `source`: what it cannot translate keeps the source text and is listed. */
export function matchMessages(source: Messages, translated: Messages, trail = ''): { messages: Messages; missing: string[] } {
  const messages: Messages = {};
  const missing: string[] = [];
  for (const [key, value] of Object.entries(source)) {
    const other = Object.hasOwn(translated, key) ? translated[key] : undefined;
    const name = `${trail}${key}`;
    if (typeof value === 'string') {
      const usable = typeof other === 'string' && variables(other) === variables(value);
      messages[key] = usable ? other : value;
      if (!usable) missing.push(name);
    } else {
      const inner = matchMessages(value, typeof other === 'object' ? other : {}, `${name}.`);
      messages[key] = inner.messages;
      missing.push(...inner.missing);
    }
  }
  return { messages, missing };
}
