import { useLocaleHead, useLocalePath } from '#i18n';

/** <html lang> and the links to the other languages; app.vue and error.vue both use it. */
export const documentHead = () => useLocaleHead();

/** The address of the home page, in the language of the visitor. Call it in "setup". */
export const useHomePath = () => useLocalePath()('/');
