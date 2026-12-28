import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { api } from '../lib/api';
import { authFetch, currentUser, onSessionEnd, signIn, signOut } from './session';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => void mockStore.set(key, value)),
  deleteItemAsync: jest.fn(async (key: string) => void mockStore.delete(key)),
}));

const user = { id: 1, email: 'a@example.test' };
const ITEMS = 'http://localhost:3001/api/items';
const answer = (status: number, body: object = {}) =>
  ({ status, ok: status < 300, json: async () => body, text: async () => JSON.stringify(body) }) as Response;

// An API whose access token "fresh" is the only one it accepts, and which renews "refresh-1" once.
function server({ refresh = 200 }: { refresh?: number | 'offline' } = {}) {
  const fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const path = url.split('/api/')[1]!;
    if (path === 'auth/refresh') {
      if (refresh === 'offline') throw new TypeError('offline');
      return answer(refresh, { accessToken: 'fresh', refreshToken: 'refresh-2' });
    }
    if (path === 'auth/login') return answer(200, { ...user, accessToken: 'fresh', refreshToken: 'refresh-1' });
    if (path === 'auth/logout') return answer(204);
    const sent = (init?.headers as Record<string, string> | undefined)?.authorization;
    return sent === 'Bearer fresh' ? answer(200, user) : answer(401);
  });
  globalThis.fetch = fetch as unknown as typeof globalThis.fetch;
  return fetch;
}

const stale = () => mockStore.set('session', JSON.stringify({ accessToken: 'stale', refreshToken: 'refresh-1' }));
const stored = () => mockStore.get('session') && JSON.parse(mockStore.get('session')!);
const refreshes = (fetch: ReturnType<typeof server>) => fetch.mock.calls.filter(([url]) => url.endsWith('refresh'));

const realFetch = globalThis.fetch;
beforeEach(() => mockStore.clear());
afterAll(() => {
  globalThis.fetch = realFetch;
});

describe('authFetch', () => {
  it('sends a request as it is while nobody is signed in', async () => {
    const fetch = server();
    const init = { method: 'POST' };
    expect((await authFetch(ITEMS, init)).status).toBe(401);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![1]).toBe(init);
  });

  // [RT-13] The stream of changes is sent this way.
  it('sends through what it is given, also after renewing, with the same signal', async () => {
    const fetch = server();
    stale();
    const send = jest.fn((url: string, init?: RequestInit) => fetch(url, init));
    const { signal } = new AbortController();
    expect((await authFetch(ITEMS, { signal }, send)).status).toBe(200);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]![1]).toMatchObject({ signal, headers: { authorization: 'Bearer fresh' } });
  });

  it('[MUI-07] renews an expired access token for "api" too, and sends the request again', async () => {
    const fetch = server();
    stale();
    expect(await api('/items')).toEqual(user);
    expect(refreshes(fetch)).toHaveLength(1);
    expect(stored()).toEqual({ accessToken: 'fresh', refreshToken: 'refresh-2' });
  });

  it('[C-MOB-01] sends the access token as a Bearer header next to the other headers', async () => {
    const fetch = server();
    await signIn({ email: user.email, password: 'long-enough' }, false);
    expect((await authFetch(ITEMS, { headers: { 'content-type': 'application/json' } })).status).toBe(200);
    expect(fetch.mock.calls[1]![1]!.headers).toEqual({ 'content-type': 'application/json', authorization: 'Bearer fresh' });
  });

  it('renews once for requests that are refused together, and keeps the new refresh token', async () => {
    stale();
    const fetch = server();
    const answers = await Promise.all([authFetch(ITEMS), authFetch(ITEMS)]);
    expect(answers.map(({ status }) => status)).toEqual([200, 200]);
    expect(refreshes(fetch)).toHaveLength(1);
    expect(JSON.parse(String(refreshes(fetch)[0]![1]!.body))).toEqual({ refreshToken: 'refresh-1' });
    expect(stored()).toEqual({ accessToken: 'fresh', refreshToken: 'refresh-2' });
  });

  it('ends the session when the refresh token is refused', async () => {
    stale();
    server({ refresh: 401 });
    const ended = jest.fn();
    const stop = onSessionEnd(ended);
    expect((await authFetch(ITEMS)).status).toBe(401);
    stop();
    expect(ended).toHaveBeenCalledTimes(1);
    expect(stored()).toBeUndefined();
  });

  it.each(['offline', 502] as const)('keeps the session when renewing fails with %s', async (refresh) => {
    stale();
    server({ refresh });
    expect((await authFetch(ITEMS)).status).toBe(401);
    expect(stored()).toBeTruthy();
    await expect(currentUser()).resolves.toBe('unreachable');
  });

  it('does not bring back a session that was left while a renewal was on its way', async () => {
    stale();
    server();
    await Promise.all([authFetch(ITEMS), signOut()]);
    expect(stored()).toBeUndefined();
  });
});

describe('a store that cannot be written', () => {
  it('keeps the renewed tokens in memory, as the old refresh token works no more', async () => {
    stale();
    const fetch = server();
    jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('full'));
    expect((await authFetch(ITEMS)).status).toBe(200);
    expect((await authFetch(ITEMS)).status).toBe(200);
    expect(refreshes(fetch)).toHaveLength(1);
    await signOut();
    await expect(currentUser()).resolves.toBe('signed-out');
  });
});

describe('currentUser', () => {
  it('knows who is signed in, after renewing if it has to', async () => {
    stale();
    server();
    await expect(currentUser()).resolves.toEqual(user);
  });

  it('is signed out when the refresh token is refused', async () => {
    stale();
    server({ refresh: 401 });
    await expect(currentUser()).resolves.toBe('signed-out');
  });

  it('takes a store that cannot be read for no session', async () => {
    jest.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error('keystore'));
    server();
    await expect(currentUser()).resolves.toBe('signed-out');
  });
});

describe('in a browser', () => {
  it('keeps the tokens in memory, where there is no secure store', async () => {
    const platform = Platform.OS;
    Platform.OS = 'web';
    server();
    await signIn({ email: user.email, password: 'long-enough' }, false);
    await expect(currentUser()).resolves.toEqual(user);
    await signOut();
    await expect(currentUser()).resolves.toBe('signed-out');
    expect(mockStore.size).toBe(0);
    Platform.OS = platform;
  });
});
