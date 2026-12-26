import { locale } from './index';

/** What the document needs for the language of the page; app.vue and error.vue both use it. */
export const documentHead = () => ({ htmlAttrs: { lang: locale } });

/** The address of the home page, in the language of the visitor. Call it in "setup". */
export const useHomePath = () => '/';
