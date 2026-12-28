import { act, render, screen } from '@testing-library/react-native';
import { useLocales } from 'expo-localization';
import { Text } from 'react-native';
import { all, pickLocale, translate, useT, type MessageKey } from '.';
import { setChoice } from './choice';
import { defaultLocale, locales, type Locale } from './config';

const device = (...codes: (string | null)[]) => codes.map((languageCode) => ({ languageCode }));
const inApp = (code: Locale) => (locales.includes(code) ? code : defaultLocale);

describe('[I18N-20] the language of the device', () => {
  it.each([
    ['Vietnamese', ['vi'], inApp('vi')],
    ['English', ['en'], inApp('en')],
    ['a language the app does not have', ['fr'], defaultLocale],
    ['the first one the app has', ['fr', locales[locales.length - 1]!], locales[locales.length - 1]!],
    ['unknown', [null], defaultLocale],
  ])('%s', (_, codes, expected) => expect(pickLocale(device(...codes))).toBe(expected));
});

function Title() {
  return <Text>{useT()('items.add')}</Text>;
}

// That the device tells the app about a change is up to "useLocales": try it on a phone.
it('[I18N-21] reads the language of the device again on each render', async () => {
  const mock = jest.mocked(useLocales);
  const set = (code: string) => mock.mockReturnValue(device(code) as unknown as ReturnType<typeof useLocales>);
  set(locales[0]!);
  const view = await render(<Title />);
  for (const code of locales) {
    set(code);
    await view.rerender(<Title />);
    expect(screen.getByText(all[code].items.add)).toBeTruthy();
  }
});

it('prefers the language chosen in the app over the one of the device', async () => {
  const view = await render(<Title />);
  for (const code of locales) {
    await act(async () => setChoice(code));
    expect(screen.getByText(all[code].items.add)).toBeTruthy();
  }
  await view.unmount();
  setChoice(null);
});

it('[I18N-19] shows a key without a message as it is', () => {
  for (const key of ['Invalid email address', 'items.nope', 'items']) expect(translate(defaultLocale, key as MessageKey)).toBe(key);
});

// Hermes may lack it: the polyfill has to work where the engine has none.
it('[I18N-22] has plural rules on an engine without them', () => {
  const native = Intl.PluralRules;
  try {
    delete (Intl as { PluralRules?: unknown }).PluralRules;
    jest.isolateModules(() => jest.requireActual('./plural'));
    expect(Intl.PluralRules).not.toBe(native);
    expect([1, 2].map((n) => new Intl.PluralRules('en').select(n))).toEqual(['one', 'other']);
    // Vietnamese rules are loaded, not the ones of another language standing in.
    expect(new Intl.PluralRules('vi').resolvedOptions().locale).toBe('vi');
    // Vietnamese has one form for every count; the data of the library said "one" for 0 and 1.
    expect([0, 1, 2].map((n) => new Intl.PluralRules('vi').select(n))).toEqual(['other', 'other', 'other']);
    expect([1, 2].map((n) => new Intl.PluralRules('vi', { type: 'ordinal' }).select(n))).toEqual(['one', 'other']);
  } finally {
    Object.defineProperty(Intl, 'PluralRules', { value: native, configurable: true, writable: true });
  }
});
