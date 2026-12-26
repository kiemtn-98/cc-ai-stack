// Every text of the screens comes from here. The app has one language: "messages/en.json".
import en from './messages/en.json';

/** Of <html lang>. */
export const locale: string = 'en';

export const messages = en;

type Keys<T> = { [K in keyof T & string]: T[K] extends string ? K : `${K}.${Keys<T[K]>}` }[keyof T & string];
/** A key that is not in the messages fails the type check. */
export type MessageKey = Keys<typeof en>;

/** "{name}" in a message is replaced by values.name. A key without a message is shown as it is. */
export function translate(key: MessageKey, values: Record<string, string | number> = {}): string {
  const text = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], en);
  if (typeof text !== 'string') return key;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
}

/** A hook, so that screens stay the same when the app gets more languages. */
export const useT = () => translate;
