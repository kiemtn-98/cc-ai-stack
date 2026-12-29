import type { Request } from 'express';
import { ACCESS_COOKIE } from '../auth/cookies';
import { bearer, cookie, type AuthRequest } from '../auth/request';
import { userIdOf } from '../auth/tokens';

/** Who holds a stream, how many they may hold, and whether they may keep it. */
export type Subscriber = { account: string; limit: number; valid: () => boolean };

// The guard has already refused whoever is not signed in.
export function subscriber(request: Request): Subscriber {
  const token = bearer(request) ?? cookie(request, ACCESS_COOKIE);
  return {
    account: String((request as AuthRequest).user!.id),
    limit: 5,
    // The stream ends when the token it was opened with does.
    valid: () => token !== undefined && userIdOf(token) !== undefined,
  };
}
