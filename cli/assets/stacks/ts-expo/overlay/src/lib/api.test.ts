import { api, ApiError } from './api';

const realFetch = globalThis.fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});
afterEach(() => jest.useRealTimers());

const answer = (status: number, body: string) => {
  const fetch = jest.fn(async (url: string, init?: RequestInit) => {
    void url;
    void init;
    return { status, ok: status < 300, text: async () => body };
  });
  globalThis.fetch = fetch as unknown as typeof globalThis.fetch;
  return fetch;
};
const failure = (promise: Promise<unknown>) => promise.then(() => undefined, (error: unknown) => error as ApiError);

describe('[MUI-07] api', () => {
  it('asks the API under its absolute address and returns the body', async () => {
    const fetch = answer(200, '{"id":1}');
    expect(await api('/items', { method: 'POST' })).toEqual({ id: 1 });
    expect(fetch.mock.calls[0]![0]).toBe('http://localhost:3001/api/items');
    expect(fetch.mock.calls[0]![1]).toMatchObject({ method: 'POST' });
  });

  it('returns nothing for an empty answer', async () => {
    answer(204, '');
    expect(await api('/items/1')).toBeUndefined();
  });

  it.each([
    ['a message', '{"message":"Too long"}', 'Too long'],
    ['a list of messages', '{"message":["one","two"]}', 'one two'],
    ['the detail of FastAPI', '{"detail":[{"msg":"Missing"}]}', 'Missing'],
    ['an error', '{"error":"Nope"}', 'Nope'],
    ['a page of a proxy', '<html>Bad gateway</html>', 'Request failed (400)'],
    ['no body', '', 'Request failed (400)'],
    ['JSON without a text', '{"code":1}', 'Request failed (400)'],
    ['JSON that is not an object', '7', 'Request failed (400)'],
  ])('throws the status with %s', async (_, body, message) => {
    answer(400, body);
    const error = await failure(api('/items'));
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, message });
  });

  it('refuses an answer that is not JSON', async () => {
    answer(200, '<html></html>');
    expect(await failure(api('/items'))).toMatchObject({ status: 200, message: 'Unexpected answer (200)' });
  });

  it('reports a server it cannot reach', async () => {
    globalThis.fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof globalThis.fetch;
    expect(await failure(api('/items'))).toMatchObject({ status: 0, message: 'Could not reach the server.' });
  });

  // As while a token is renewed: nothing listens to the signal.
  it('gives up after 15 seconds also when the request does not stop by itself', async () => {
    jest.useFakeTimers();
    globalThis.fetch = jest.fn(() => new Promise(() => {})) as unknown as typeof globalThis.fetch;
    const result = failure(api('/items'));
    await jest.advanceTimersByTimeAsync(15_000);
    expect(await result).toMatchObject({ status: 0, message: 'The server took too long to answer.' });
  });

  it('gives up after 15 seconds', async () => {
    jest.useFakeTimers();
    globalThis.fetch = jest.fn(
      (_: string, init: RequestInit) => new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted')))),
    ) as unknown as typeof globalThis.fetch;
    const result = failure(api('/items'));
    await jest.advanceTimersByTimeAsync(15_000);
    expect(await result).toMatchObject({ status: 0, message: 'The server took too long to answer.' });
  });
});
