import type { CookieOptions, Request, Response } from 'express';
import { ACCESS_SECONDS, REFRESH_SECONDS, type Tokens } from './tokens';
import { overHttps } from './request';

export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';

// "Lax" lets a link to the app arrive signed in. The refresh token only ever goes to the auth routes.
const options = (request: Request, sameSite: 'lax' | 'strict', path: string): CookieOptions => ({
  httpOnly: true,
  secure: overHttps(request),
  sameSite,
  path,
});
const access = (request: Request) => options(request, 'lax', '/api');
const refresh = (request: Request) => options(request, 'strict', '/api/auth');

export function setSessionCookies(request: Request, response: Response, tokens: Tokens): void {
  response.cookie(ACCESS_COOKIE, tokens.accessToken, { ...access(request), maxAge: ACCESS_SECONDS * 1000 });
  response.cookie(REFRESH_COOKIE, tokens.refreshToken, { ...refresh(request), maxAge: REFRESH_SECONDS * 1000 });
}

export function clearSessionCookies(request: Request, response: Response): void {
  response.clearCookie(ACCESS_COOKIE, access(request));
  response.clearCookie(REFRESH_COOKIE, refresh(request));
}
