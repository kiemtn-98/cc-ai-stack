// Chooses the language before the app is drawn.
import { detectLocale, savedLocale } from './detect';
import { i18n } from './index';

const locale = detectLocale(savedLocale(), navigator.languages);
i18n.global.locale.value = locale;
document.documentElement.lang = locale;
