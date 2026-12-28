// Hermes, the engine of the app, does not list Intl.PluralRules, which the plural messages need.
// This adds it only where it is missing, with the rules of each language of the app.
import '@formatjs/intl-pluralrules/polyfill.js';
import '@formatjs/intl-pluralrules/locale-data/en.js';
import '@formatjs/intl-pluralrules/locale-data/vi.js';

// The Vietnamese data of the library picks "one" for 0 and 1, but Vietnamese has one form for every count (CLDR).
// "one" stays for the ordinal ("thứ nhất"). An engine with its own rules has no "__addLocaleData" and is left alone.
(Intl.PluralRules as { __addLocaleData?: (data: unknown) => void }).__addLocaleData?.({
  locale: 'vi',
  data: {
    categories: { cardinal: ['other'], ordinal: ['one', 'other'] },
    fn: (count: unknown, ordinal?: boolean) => (ordinal && Math.abs(Number(String(count))) === 1 ? 'one' : 'other'),
    pluralRanges: { cardinal: { other_other: 'other' }, ordinal: {} },
  },
});
