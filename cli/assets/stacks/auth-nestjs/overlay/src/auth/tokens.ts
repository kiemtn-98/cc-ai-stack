import { createHash, randomBytes } from 'node:crypto';
import { sign, verify } from 'jsonwebtoken';

export const ACCESS_SECONDS = 15 * 60;
export const REFRESH_SECONDS = 14 * 24 * 60 * 60;
const ISSUER = '__PROJECT_NAME__';

export type Tokens = { accessToken: string; refreshToken: string };

function secret(): string {
  const value = process.env.JWT_SECRET ?? '';
  if (Buffer.byteLength(value) < 32) throw new Error('JWT_SECRET must be set to at least 32 bytes (see .env.example)');
  return value;
}

export const signAccess = (userId: number): string =>
  sign({}, secret(), { algorithm: 'HS256', expiresIn: ACCESS_SECONDS, issuer: ISSUER, subject: String(userId) });

/** The user id of a valid access token. The algorithm is fixed, so a token cannot choose it. */
export function userIdOf(token: string): number | undefined {
  const key = secret();
  try {
    const payload = verify(token, key, { algorithms: ['HS256'], issuer: ISSUER });
    if (typeof payload === 'string' || typeof payload.exp !== 'number') return undefined;
    const id = Number(payload.sub);
    return Number.isSafeInteger(id) && id > 0 ? id : undefined;
  } catch {
    return undefined;
  }
}

export const newRefreshToken = (): string => randomBytes(32).toString('base64url');

/** What the database holds: a random token of this length needs no slow hash. */
export const tokenHash = (token: string): string => createHash('sha256').update(token).digest('hex');
