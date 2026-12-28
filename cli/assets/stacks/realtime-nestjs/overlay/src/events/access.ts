import type { Request } from 'express';

/** Who holds a stream, how many they may hold, and whether they may keep it. */
export type Subscriber = { account: string; limit: number; valid: () => boolean };

// Without sign-in every caller counts as one, so this limits the streams of the whole server.
export const subscriber: (request: Request) => Subscriber = () => ({ account: '', limit: 100, valid: () => true });
