// What the sign-in reads from a request. Caddy or the load balancer stands in front of the API.
import type { Request } from 'express';
import type { User } from './auth.service';

export type AuthRequest = Request & { user?: User };

const last = (header: string | string[] | undefined): string | undefined =>
  String(header ?? '')
    .split(',')
    .at(-1)!
    .trim() || undefined;

/** The last hop is the one the proxy wrote; anything before it comes from the caller and can be made up. */
export const clientAddress = (request: Request): string => last(request.headers['x-forwarded-for']) ?? request.socket.remoteAddress ?? '';

/** A server without a domain serves plain HTTP, where a "Secure" cookie would never come back. */
export const overHttps = (request: Request): boolean => request.secure || last(request.headers['x-forwarded-proto']) === 'https';

export function cookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.cookie ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return undefined;
}

export const bearer = (request: Request): string | undefined => /^Bearer +(\S+)$/i.exec(request.headers.authorization ?? '')?.[1];

/** For apps without cookies: the tokens go in the body, and no cookie is read or written. */
export const wantsTokens = (request: Request): boolean => request.headers['x-auth-mode'] === 'token';
