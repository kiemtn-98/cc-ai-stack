import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { apiUrl } from '../config';
import { messages } from '../i18n';
import { ItemsScreen } from './items-screen';

const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });

type Options = { listFails?: boolean; createFails?: boolean; offline?: boolean; seed?: string[]; failMore?: number };

// A tiny in-memory API behind fetch, newest first.
function stubApi(options: Options = {}) {
  const items = (options.seed ?? []).map((title, index) => ({ id: index + 1, title })).reverse();
  let failures = options.failMore ?? 0;
  const fetch = jest.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      if (options.offline) throw new TypeError('Network request failed');
      if (options.createFails) return json({}, 400);
      items.unshift({ id: items.length + 1, ...JSON.parse(String(init.body)) });
      return json(items[0], 201);
    }
    if (options.listFails) return json({}, 502);
    const cursor = /cursor=(\d+)/.exec(url)?.[1];
    if (cursor && failures-- > 0) return json({}, 502);
    // Two per page here, so that a few items make several pages.
    const rest = items.filter((item) => !cursor || item.id < Number(cursor));
    return json({ items: rest.slice(0, 2), nextCursor: rest.length > 2 ? String(rest[1]!.id) : null });
  });
  globalThis.fetch = fetch as unknown as typeof globalThis.fetch;
  return fetch;
}

const posts = (fetch: ReturnType<typeof stubApi>) => fetch.mock.calls.filter(([, init]) => init?.method === 'POST');

const submit = async (text: string) => {
  await fireEvent.changeText(screen.getByLabelText(messages.items.newItem), text);
  await fireEvent.press(screen.getByRole('button', { name: messages.items.add }));
};

const realFetch = globalThis.fetch;
afterAll(() => {
  globalThis.fetch = realFetch;
});

describe('ItemsScreen', () => {
  it('lists the items the API already has', async () => {
    stubApi({ seed: ['bread', 'milk'] });
    await render(<ItemsScreen />);
    expect(await screen.findByText('bread')).toBeTruthy();
    expect(screen.getByText('milk')).toBeTruthy();
    expect(screen.queryByText(messages.items.empty)).toBeNull();
  });

  it('shows the items of the API after adding one', async () => {
    const fetch = stubApi();
    await render(<ItemsScreen />);
    await screen.findByText(messages.items.empty);
    await submit('  first  ');
    expect(await screen.findByText('first')).toBeTruthy();
    expect(fetch.mock.calls[0]![0]).toBe('http://localhost:3001/api/items');
    expect(posts(fetch)).toHaveLength(1);
    expect(posts(fetch)[0]![1]!.body).toBe('{"title":"first"}');
    expect(screen.getByLabelText(messages.items.newItem).props.value).toBe('');
  });

  it('does not send a blank title', async () => {
    const fetch = stubApi();
    await render(<ItemsScreen />);
    await submit('   ');
    expect(posts(fetch)).toEqual([]);
  });

  // Both presses happen before React re-renders, so a disabled button cannot stop the second one.
  it('sends one request when pressed twice in a row', async () => {
    const fetch = stubApi();
    await render(<ItemsScreen />);
    await fireEvent.changeText(screen.getByLabelText(messages.items.newItem), 'once');
    const button = screen.getByRole('button', { name: messages.items.add });
    await act(async () => {
      button.props.onClick?.({ persist() {}, stopPropagation() {} });
      button.props.onClick?.({ persist() {}, stopPropagation() {} });
    });
    expect(await screen.findByText('once')).toBeTruthy();
    expect(posts(fetch)).toHaveLength(1);
  });

  it.each([
    ['a rejected item', { createFails: true }],
    ['a network error', { offline: true }],
  ])('reports %s and accepts another try', async (_, options) => {
    const fetch = stubApi(options);
    await render(<ItemsScreen />);
    await submit('x');
    expect(await screen.findByRole('alert')).toHaveTextContent(messages.items.addFailed);
    await fireEvent.press(screen.getByRole('button', { name: messages.items.add }));
    expect(posts(fetch)).toHaveLength(2);
  });

  const loadMore = () => screen.queryByRole('button', { name: messages.items.loadMore });

  it('[PG-04] loads more until the last page', async () => {
    const fetch = stubApi({ seed: ['one', 'two', 'three'] });
    await render(<ItemsScreen />);
    await screen.findByText('three');
    expect(screen.queryByText('one')).toBeNull();
    await fireEvent.press(loadMore()!);
    expect(await screen.findByText('one')).toBeTruthy();
    expect(screen.getByText('three')).toBeTruthy();
    expect(loadMore()).toBeNull();
    expect(fetch.mock.calls[1]![0]).toBe('http://localhost:3001/api/items?cursor=2');
  });

  it('[PG-04] keeps the list when the next page fails, and tries again', async () => {
    // The query tries twice on its own.
    stubApi({ seed: ['one', 'two', 'three'], failMore: 2 });
    await render(<ItemsScreen />);
    await screen.findByText('three');
    await fireEvent.press(loadMore()!);
    expect(await screen.findByRole('alert', {}, { timeout: 5000 })).toHaveTextContent(messages.items.loadMoreFailed);
    expect(screen.getByText('three')).toBeTruthy();
    await fireEvent.press(loadMore()!);
    expect(await screen.findByText('one')).toBeTruthy();
  });

  // "cc-ai-stack add mobile expo" also adds the app to a project whose API still answers a plain list.
  it('shows the list of an API without pages', async () => {
    globalThis.fetch = jest.fn(async () => json([{ id: 1, title: 'old' }])) as unknown as typeof globalThis.fetch;
    await render(<ItemsScreen />);
    expect(await screen.findByText('old')).toBeTruthy();
    expect(loadMore()).toBeNull();
  });

  it('reports an unreachable API', async () => {
    stubApi({ listFails: true });
    await render(<ItemsScreen />);
    expect(await screen.findByRole('alert', {}, { timeout: 5000 })).toHaveTextContent(messages.items.unreachable);
  });
});

describe('apiUrl', () => {
  it.each([
    [undefined, 'http://localhost:3001'],
    ['', 'http://localhost:3001'],
    ['https://example.com/', 'https://example.com'],
    ['http://10.0.2.2:3001', 'http://10.0.2.2:3001'],
  ])('%s -> %s', (value, expected) => expect(apiUrl(value)).toBe(expected));
});
