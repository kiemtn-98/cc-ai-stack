// Choosing the language inside the app plugs in here. Does nothing until the app has more than one.
import type { ReactNode } from 'react';

/** Holds the screens back until the saved choice is known. */
export function LanguageGate({ children }: { children: ReactNode }) {
  return children;
}

/** Options of the header of every screen. */
export const languageOptions = {};
