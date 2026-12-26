import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultLocale, locales } from './config';
import { detectLocale, savedLocale, saveLocale } from './detect';

afterEach(() => vi.unstubAllGlobals());

describe('the language of the app', () => {
  it('is the saved one, whatever the browser asks for', () => {
    for (const locale of locales) expect(detectLocale(locale, ['fr-FR'])).toBe(locale);
  });

  it('is the first one of the browser that the app has, without a saved one', () => {
    for (const locale of locales) expect(detectLocale(null, ['fr-FR', `${locale.toUpperCase()}-XX`])).toBe(locale);
  });

  it('[I18N-13] is the default one for a saved value or a browser the app does not know', () => {
    expect(detectLocale('xx', ['fr-FR'])).toBe(defaultLocale);
    expect(detectLocale(null, [])).toBe(defaultLocale);
  });

  it('[I18N-13] is not remembered, and nothing fails, when the storage is refused', () => {
    const refused = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    vi.stubGlobal('localStorage', { getItem: refused, setItem: refused });
    expect(savedLocale()).toBeNull();
    expect(() => saveLocale(defaultLocale)).not.toThrow();
  });
});
