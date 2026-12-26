import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from './api';

const renew = vi.hoisted(() => vi.fn<(path: string) => Promise<boolean>>());
vi.mock('../auth/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../auth/session')>();
  renew.mockImplementation(actual.renewSession);
  return { renewSession: renew };
});

const answer = (body: string | null, status: number) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));
const failure = () => api('/x').then(() => undefined, (error: unknown) => error as ApiError);

afterEach(() => vi.unstubAllGlobals());

describe('api', () => {
  it('returns the JSON of the answer', async () => {
    answer('{"id":1}', 200);
    await expect(api('/x')).resolves.toEqual({ id: 1 });
  });

  it('accepts an answer without content', async () => {
    answer(null, 204);
    await expect(api('/x')).resolves.toBeUndefined();
  });

  it.each([
    ['a message', '{"message":"Too long","error":"Bad Request"}', 'Too long'],
    ['a list of messages', '{"message":["Too long","Required"]}', 'Too long Required'],
    ['details', '{"detail":[{"msg":"Field required"}]}', 'Field required'],
    ['an error', '{"error":"Not found"}', 'Not found'],
  ])('keeps %s of the server', async (_, body, message) => {
    answer(body, 400);
    expect(await failure()).toMatchObject({ status: 400, message });
  });

  it.each(['<html>Bad gateway</html>', '', '{}', 'null'])('does not show %j to the user', async (body) => {
    answer(body, 502);
    expect(await failure()).toMatchObject({ status: 502, message: 'Request failed (502)' });
  });

  it('rejects a successful answer that is not JSON', async () => {
    answer('<html></html>', 200);
    expect(await failure()).toMatchObject({ status: 200, message: 'Unexpected answer (200)' });
  });

  it.each([
    ['a lost connection', new TypeError('fetch failed'), 'Could not reach the server.'],
    ['a timeout', new DOMException('timed out', 'TimeoutError'), 'The server took too long to answer.'],
  ])('reports %s', async (_, cause, message) => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(cause)));
    const error = await failure();
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0, message });
  });

  it('gives a 401 to the caller while nothing renews the session', async () => {
    answer('{"message":"Sign in"}', 401);
    expect(await failure()).toMatchObject({ status: 401, message: 'Sign in' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('sends the request once more after the session was renewed', async () => {
    const fetch = vi.fn(async () => new Response('{}', { status: 401 })).mockResolvedValueOnce(new Response('', { status: 401 })).mockResolvedValueOnce(new Response('{"id":1}'));
    vi.stubGlobal('fetch', fetch);
    renew.mockResolvedValueOnce(true);
    await expect(api('/x')).resolves.toEqual({ id: 1 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('does not repeat a request that is refused again', async () => {
    answer('', 401);
    renew.mockResolvedValueOnce(true);
    expect(await failure()).toMatchObject({ status: 401 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('keeps the time limit when the caller can cancel', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response('[]'));
    vi.stubGlobal('fetch', fetch);
    const caller = new AbortController();
    const timeout = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal);
    await api('/x', { signal: caller.signal });
    timeout.abort();
    expect(fetch.mock.calls[0]![1]?.signal?.aborted).toBe(true);
    vi.restoreAllMocks();
  });

  it('passes a cancellation of the caller on', async () => {
    const cancelled = new DOMException('cancelled', 'AbortError');
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(cancelled)));
    const caller = new AbortController();
    caller.abort();
    await expect(api('/x', { signal: caller.signal })).rejects.toBe(cancelled);
  });

  it('gives every request a time limit', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response('[]'));
    vi.stubGlobal('fetch', fetch);
    await api('/x');
    expect(fetch.mock.calls[0]![1]?.signal).toBeInstanceOf(AbortSignal);
  });
});
