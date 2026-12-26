import { describe, expect, it } from 'vitest';
import en from './messages/en.json';
import vi from './messages/vi.json';

const entries = (node: object, prefix = ''): [string, string][] =>
  Object.entries(node).flatMap(([key, value]) => (typeof value === 'string' ? [[prefix + key, value] as [string, string]] : entries(value as object, `${prefix}${key}.`)));
// The names a text expects, such as "{name}". The branch of a plural, as in "one {item}", is not one.
const variables = (text: string) => [...new Set([...text.matchAll(/(?<!(?:zero|one|two|few|many|other|=\d+)\s*)\{\s*(\w+)/g)].map((match) => match[1]))].sort();
const shape = (messages: object) => Object.fromEntries(entries(messages).map(([key, text]) => [key, variables(text)]));

// The type check only finds a missing key. Add a language here when you add its file.
describe('[I18N-06] the languages of the app', () => {
  it.each([['vi', vi]])('%s has the keys and variables of the English messages, and no empty text', (_, messages) => {
    expect(shape(messages)).toEqual(shape(en));
    expect(entries(messages).filter(([, text]) => !text.trim())).toEqual([]);
  });
});
