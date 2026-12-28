// The language chosen inside the app, if any: it wins over the one of the device.
import { useSyncExternalStore } from 'react';
import type { Locale } from './config';

/** null: follow the device. */
let chosen: Locale | null = null;
const listeners = new Set<() => void>();

export function setChoice(next: Locale | null): void {
  chosen = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useChoice = () => useSyncExternalStore(subscribe, () => chosen);
