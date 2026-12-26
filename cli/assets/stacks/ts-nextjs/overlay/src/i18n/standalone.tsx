import type { ReactNode } from 'react';
import { locale } from './index';

/** For the page that replaces the root layout: it has nothing around it that knows the language. */
export function Standalone({ children }: { children: (locale: string) => ReactNode }) {
  return children(locale);
}
