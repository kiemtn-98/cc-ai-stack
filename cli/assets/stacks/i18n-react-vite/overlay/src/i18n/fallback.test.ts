import { describe, expect, it } from 'vitest';
import { translate, type MessageKey } from '.';
import { locales } from './config';

// A key that is not there, such as a sentence written in a schema, must not break the screen that shows it.
describe('[I18N-19] a key without a message', () => {
  it.each(['Invalid email address', 'items.nope', 'nope.nope', 'items'])('%s is shown as it is', (key) => {
    for (const locale of locales) expect(translate(locale, key as MessageKey)).toBe(key);
  });
});
