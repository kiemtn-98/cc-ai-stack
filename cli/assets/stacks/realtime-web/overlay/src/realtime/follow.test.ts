import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { follow } from './follow';

class Source {
  static all: Source[] = [];
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  onerror?: () => void;
  close = vi.fn();
  url: string;
  constructor(url: string) {
    this.url = url;
    Source.all.push(this);
  }
}

const last = () => Source.all.at(-1)!;
const reload = vi.fn(async () => undefined);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('EventSource', Source);
  vi.spyOn(Math, 'random').mockReturnValue(1);
  Source.all = [];
  reload.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('follow', () => {
  it('reads the list once for several changes, and only for its own', async () => {
    follow('items', reload);
    expect(last().url).toBe('/api/events');
    last().onmessage!({ data: 'files' });
    await vi.advanceTimersByTimeAsync(500);
    expect(reload).not.toHaveBeenCalled();
    last().onmessage!({ data: 'items' });
    last().onmessage!({ data: '*' });
    await vi.advanceTimersByTimeAsync(500);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reads one at a time, and once more for what changed meanwhile', async () => {
    let done = () => {};
    const slow = vi.fn(() => new Promise<void>((resolve) => (done = resolve)));
    follow('items', slow);
    last().onmessage!({ data: 'items' });
    await vi.advanceTimersByTimeAsync(500);
    last().onmessage!({ data: 'items' });
    last().onmessage!({ data: 'items' });
    await vi.advanceTimersByTimeAsync(5000);
    expect(slow).toHaveBeenCalledTimes(1);
    done();
    await vi.advanceTimersByTimeAsync(500);
    expect(slow).toHaveBeenCalledTimes(2);
  });

  it('[RT-16] reads and connects again after a lost stream, waiting longer each time', async () => {
    follow('items', reload);
    last().onerror!();
    await vi.advanceTimersByTimeAsync(1000);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(Source.all).toHaveLength(2);
    last().onerror!();
    await vi.advanceTimersByTimeAsync(1999);
    expect(Source.all).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(Source.all).toHaveLength(3);
    // An open stream starts the waiting over.
    last().onopen!();
    await vi.advanceTimersByTimeAsync(500);
    last().onerror!();
    await vi.advanceTimersByTimeAsync(1000);
    expect(Source.all).toHaveLength(4);
  });

  it('[RT-14] stops for good when it is no longer followed', async () => {
    const stop = follow('items', reload);
    last().onerror!();
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(Source.all).toHaveLength(1);
    expect(reload).not.toHaveBeenCalled();
  });

  it('does not connect again when it is stopped while the list is read', async () => {
    let done = () => {};
    const stop = follow('items', () => new Promise<void>((resolve) => (done = resolve)));
    last().onerror!();
    await vi.advanceTimersByTimeAsync(1000);
    stop();
    done();
    await vi.advanceTimersByTimeAsync(0);
    expect(Source.all).toHaveLength(1);
  });

  it('does nothing where there is no EventSource', () => {
    vi.stubGlobal('EventSource', undefined);
    expect(() => follow('items', reload)()).not.toThrow();
  });
});
