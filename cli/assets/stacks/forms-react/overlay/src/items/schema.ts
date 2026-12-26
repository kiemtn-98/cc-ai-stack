import { z } from 'zod';

// The same limits as the API, which stays the authority. Length counts UTF-16 units:
// never more lenient than what a server or database accepts.
export const itemSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Enter a title.')
    .max(200, 'Use at most 200 characters.')
    .refine((title) => !title.includes('\0'), 'Remove the NUL character.'),
});

export type ItemValues = z.infer<typeof itemSchema>;
