import { z } from 'zod';
import type { MessageKey } from '../i18n';

// The same limits as the API, which stays the authority. Length counts UTF-16 units:
// never more lenient than what a server or database accepts.
// A message is a key of "src/i18n": the form translates it.
export const itemSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'form.titleRequired' satisfies MessageKey)
    .max(200, 'form.titleTooLong' satisfies MessageKey)
    .refine((title) => !title.includes('\0'), 'form.titleNul' satisfies MessageKey),
});

export type ItemValues = z.infer<typeof itemSchema>;
