import { fetch as streamingFetch } from 'expo/fetch';
import { AppState, type AppStateStatus } from 'react-native';
import { follow } from './follow';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
// Sign-in is tested on its own: here the request goes out as it is.
jest.mock('../auth/session', () => ({
  authFetch: (url: string, init: RequestInit, send: (url: string, init: RequestInit) => Promise<Response>) => send(url, init),
}));

type Read = { done: boolean; value?: Uint8Array };

/** One stream of the server: what "push" and "end" do arrives at the app. */
function server() {
  const queue: Read[] = [];
  let waiting: ((read: Read) => void) | undefined;
  const give = (read: Read) => {
    if (waiting) waiting(read);
    else queue.push(read);
    waiting = undefined;
  };
  return {
    response: {
      ok: true,
      body: { getReader: () => ({ read: () => new Promise<Read>((resolve) => (queue.length ? resolve(queue.shift()!) : (waiting = resolve))) }) },
    },
    push: (text: string) => give({ done: false, value: new TextEncoder().encode(text) }),
    end: () => give({ done: true }),
  };
}

const fetched = jest.mocked(streamingFetch) as unknown as jest.Mock;
const signals = () => fetched.mock.calls.map(([, init]) => (init as { signal: AbortSignal }).signal);
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);

describe('follow', () => {
  let change: (state: AppStateStatus) => void;
  const remove = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    fetched.mockReset();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      change = listener;
      return { remove } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('reads once after connecting and once for changes that arrive together, however they are cut', async () => {
    const stream = server();
    fetched.mockResolvedValue(stream.response);
    const reload = jest.fn(async () => {});
    const stop = follow('items', reload);
    await pass(500);
    expect(reload).toHaveBeenCalledTimes(1);
    stream.push(': connected\n\ndata: other\n\n');
    await pass(500);
    expect(reload).toHaveBeenCalledTimes(1);
    stream.push('data: it');
    stream.push('ems\n\ndata:items\n\ndata: *\n\n');
    await pass(500);
    expect(reload).toHaveBeenCalledTimes(2);
    stop();
    expect(remove).toHaveBeenCalled();
    expect(signals()[0]!.aborted).toBe(true);
  });

  // [RT-21]
  it('closes in the background and reads again on return', async () => {
    fetched.mockImplementation(async () => server().response);
    const reload = jest.fn(async () => {});
    const stop = follow('items', reload);
    await pass(500);
    change('inactive');
    expect(signals()[0]!.aborted).toBe(false);
    change('background');
    expect(signals()[0]!.aborted).toBe(true);
    change('active');
    change('active');
    await pass(500);
    expect(fetched).toHaveBeenCalledTimes(2);
    expect(reload).toHaveBeenCalledTimes(2);
    stop();
  });

  // [RT-16]
  it('connects again, waiting longer each time it cannot', async () => {
    fetched.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ ok: false }).mockImplementation(async () => server().response);
    jest.spyOn(Math, 'random').mockReturnValue(1);
    const reload = jest.fn(async () => {});
    const stop = follow('items', reload);
    await pass(1000);
    expect(fetched).toHaveBeenCalledTimes(2);
    await pass(1999);
    expect(fetched).toHaveBeenCalledTimes(2);
    await pass(1);
    expect(fetched).toHaveBeenCalledTimes(3);
    await pass(500);
    // Before each new try, so also while every one is refused.
    expect(reload).toHaveBeenCalledTimes(2);
    stop();
  });

  it('gives up a connection that says nothing and opens another', async () => {
    // As the real one does: a read on its way fails when the request is aborted.
    fetched.mockImplementation(async (_url: string, { signal }: { signal: AbortSignal }) => ({
      ok: true,
      body: { getReader: () => ({ read: () => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))) }) },
    }));
    const stop = follow('items', async () => {});
    await pass(60_000);
    expect(signals()[0]!.aborted).toBe(true);
    await pass(1_000);
    expect(fetched).toHaveBeenCalledTimes(2);
    stop();
  });

  it('reads one at a time, and once more for what changed meanwhile', async () => {
    const stream = server();
    fetched.mockResolvedValue(stream.response);
    let done = () => {};
    const slow = jest.fn(() => new Promise<void>((resolve) => (done = resolve)));
    const stop = follow('items', slow);
    await pass(500);
    stream.push('data: items\n\n');
    stream.push('data: items\n\n');
    await pass(5000);
    expect(slow).toHaveBeenCalledTimes(1);
    done();
    await pass(500);
    expect(slow).toHaveBeenCalledTimes(2);
    stop();
  });
});
