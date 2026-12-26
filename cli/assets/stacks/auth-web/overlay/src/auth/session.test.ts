import { afterEach, describe, expect, it, vi } from 'vitest';
import { onSessionEnd, renewSession } from './session';

// Answers each path with the status of the moment, and records what was asked.
function server(statuses: Record<string, number>) {
  const fetch = vi.fn(async (url: string) => new Response(null, { status: statuses[url] ?? 500 }));
  vi.stubGlobal('fetch', fetch);
  return () => fetch.mock.calls.map(([url]) => url);
}

afterEach(() => vi.unstubAllGlobals());

describe('renewSession', () => {
  it('[C-WEB-04] asks for a new access token', async () => {
    const asked = server({ '/api/auth/me': 401, '/api/auth/refresh': 204 });
    await expect(renewSession('/items')).resolves.toBe(true);
    expect(asked()).toEqual(['/api/auth/me', '/api/auth/refresh']);
  });

  it('[C-WEB-10] renews once for requests that fail together', async () => {
    const asked = server({ '/api/auth/me': 401, '/api/auth/refresh': 204 });
    await expect(Promise.all([renewSession('/items'), renewSession('/items'), renewSession('/auth/me')])).resolves.toEqual([true, true, true]);
    expect(asked().filter((url) => url === '/api/auth/refresh')).toHaveLength(1);
  });

  it('sends no refresh token again when another tab has already renewed', async () => {
    const asked = server({ '/api/auth/me': 200 });
    await expect(renewSession('/items')).resolves.toBe(true);
    expect(asked()).toEqual(['/api/auth/me']);
  });

  it('[C-WEB-04] reports the end of the session', async () => {
    server({ '/api/auth/me': 401, '/api/auth/refresh': 401 });
    const ended = vi.fn();
    const stop = onSessionEnd(ended);
    await expect(renewSession('/items')).resolves.toBe(false);
    stop();
    await expect(renewSession('/items')).resolves.toBe(false);
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it('keeps the session while the server is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
    const ended = vi.fn();
    const stop = onSessionEnd(ended);
    await expect(renewSession('/items')).resolves.toBe(false);
    stop();
    expect(ended).not.toHaveBeenCalled();
  });

  it('waits its turn where the browser has locks', async () => {
    server({ '/api/auth/me': 200 });
    const request = vi.fn(async (_name: string, work: () => Promise<boolean>) => work());
    vi.stubGlobal('navigator', { locks: { request } });
    await expect(renewSession('/items')).resolves.toBe(true);
    expect(request).toHaveBeenCalledWith('auth-refresh', expect.any(Function));
  });

  it.each(['/auth/login', '/auth/register', '/auth/logout'])('leaves a refused %s as it is', async (path) => {
    const asked = server({});
    await expect(renewSession(path)).resolves.toBe(false);
    expect(asked()).toEqual([]);
  });
});
