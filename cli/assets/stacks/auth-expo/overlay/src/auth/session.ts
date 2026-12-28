// Who is signed in. An app has no cookies scripts cannot read: it asks for the tokens in the body
// ("X-Auth-Mode: token"), keeps them in the secure store of the device and sends the access token as a Bearer header.
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { API_URL } from '../config';

export type User = { id: number; email: string };
export type Credentials = { email: string; password: string };
type Tokens = { accessToken: string; refreshToken: string };

/** A sign-in the API refused; "status" says why. */
export class AuthError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`Sign-in refused (${status})`);
    this.name = 'AuthError';
    this.status = status;
  }
}

const KEY = 'session';
const TIMEOUT_MS = 15_000;

// What the secure store does not hold: always in Expo web, which has none (a reload signs out there), and elsewhere
// after a failed write. The server has already replaced the old refresh token, so the new one must not be lost.
let unsaved: string | null | undefined;
const inBrowser = () => Platform.OS === 'web';

async function read(): Promise<Tokens | undefined> {
  try {
    const stored = inBrowser() || unsaved !== undefined ? unsaved : await SecureStore.getItemAsync(KEY);
    return stored ? (JSON.parse(stored) as Tokens) : undefined;
  } catch {
    // A store that cannot be read, as after some restores of a device, only means signing in again.
    return undefined;
  }
}

async function write(tokens?: Tokens): Promise<void> {
  const value = tokens ? JSON.stringify({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken }) : null;
  unsaved = value;
  if (inBrowser()) return;
  try {
    if (value) await SecureStore.setItemAsync(KEY, value);
    else await SecureStore.deleteItemAsync(KEY);
    unsaved = undefined;
  } catch {
    // Kept in memory: the session lasts until the app is closed.
  }
}

const listeners = new Set<() => void>();

/** Runs "listener" when the session is over and only a new sign-in helps. */
export function onSessionEnd(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

// Signing in, renewing and signing out change the same tokens, so one runs after the other: a renewal that
// answers late must not bring back a session the user has just left.
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work);
  queue = run.catch(() => undefined);
  return run;
}

async function post(path: string, body: object): Promise<Response> {
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), TIMEOUT_MS);
  try {
    return await fetch(`${API_URL}/api/auth/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-auth-mode': 'token' },
      body: JSON.stringify(body),
      signal: limit.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

const signed = (init: RequestInit | undefined, tokens: Tokens | undefined): RequestInit | undefined =>
  tokens ? { ...init, headers: { ...(init?.headers as Record<string, string>), authorization: `Bearer ${tokens.accessToken}` } } : init;

/** The tokens to use after "refused" was, or nothing when they cannot be renewed now. */
const renew = (refused: string): Promise<Tokens | undefined> =>
  inTurn(async () => {
    const current = await read();
    // Another request has renewed while this one waited: its refresh token works only once.
    if (!current || current.accessToken !== refused) return current;
    const response = await post('refresh', { refreshToken: current.refreshToken });
    if (response.status === 401) {
      await write();
      listeners.forEach((listener) => listener());
      return undefined;
    }
    if (!response.ok) return undefined;
    const next = (await response.json()) as Tokens;
    await write(next);
    return next;
  }).catch(() => undefined);

/** What sends a request: "fetch", or one that can read the answer while it arrives. */
export type Send = (url: string, init?: RequestInit) => Promise<Response>;

/** How a request to the API is sent: with who is calling, and once more after the access token was renewed. */
export async function authFetch(url: string, init?: RequestInit, send: Send = fetch): Promise<Response> {
  const tokens = await read();
  const response = await send(url, signed(init, tokens));
  if (response.status !== 401 || !tokens) return response;
  const renewed = await renew(tokens.accessToken);
  return renewed ? send(url, signed(init, renewed)) : response;
}

/** "unreachable" is not signed out: asking for the password then would be wrong. */
export async function currentUser(): Promise<User | 'signed-out' | 'unreachable'> {
  if (!(await read())) return 'signed-out';
  try {
    const response = await authFetch(`${API_URL}/api/auth/me`);
    if (response.ok) return (await response.json()) as User;
    // Tokens that are still there after a 401 could not be renewed, which says nothing about them.
    return response.status === 401 && !(await read()) ? 'signed-out' : 'unreachable';
  } catch {
    return 'unreachable';
  }
}

export const signIn = ({ email, password }: Credentials, createAccount: boolean): Promise<User> =>
  inTurn(async () => {
    const response = await post(createAccount ? 'register' : 'login', { email, password });
    if (!response.ok) throw new AuthError(response.status);
    const body = (await response.json()) as User & Tokens;
    await write(body);
    return { id: body.id, email: body.email };
  });

/** Ends the session on the server first: the tokens stay while it has not, so the screen claims nothing false. */
export const signOut = (): Promise<void> =>
  inTurn(async () => {
    const tokens = await read();
    if (tokens) {
      const response = await post('logout', { refreshToken: tokens.refreshToken });
      if (!response.ok) throw new AuthError(response.status);
    }
    await write();
  });
