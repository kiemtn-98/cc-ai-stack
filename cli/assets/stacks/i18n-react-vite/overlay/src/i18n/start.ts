// Chooses the language before the app is drawn.
import { detectLocale, savedLocale } from './detect';
import { setLocale } from './store';

setLocale(detectLocale(savedLocale(), navigator.languages));
