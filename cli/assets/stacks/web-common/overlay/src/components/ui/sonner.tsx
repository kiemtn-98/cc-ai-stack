'use client';

import { Toaster as Sonner, type ToasterProps } from 'sonner';

/** Shows the result of an action. Errors of a form stay next to the form. */
export function Toaster(props: ToasterProps) {
  return <Sonner theme="system" {...props} />;
}
