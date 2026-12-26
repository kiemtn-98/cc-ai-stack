import type { ReactNode } from 'react';

/** Sign-in plugs in here. Shows the page as it is until the project has it (auth). */
export function AuthGate({ children }: { children: ReactNode }) {
  return children;
}
