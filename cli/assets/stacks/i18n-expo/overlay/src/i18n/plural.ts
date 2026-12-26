// Hermes, the engine of the app, does not list Intl.PluralRules, which the plural messages need.
// This adds it only where it is missing, with the rules of each language of the app.
import '@formatjs/intl-pluralrules/polyfill.js';
import '@formatjs/intl-pluralrules/locale-data/en.js';
import '@formatjs/intl-pluralrules/locale-data/vi.js';
