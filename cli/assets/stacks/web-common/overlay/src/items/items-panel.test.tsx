import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Toaster } from '@/components/ui/sonner';
import { ItemsPanel } from './items-panel';
import { messages } from '../i18n';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const page = (items: unknown[], nextCursor: string | null = null) => ({ items, nextCursor });

// A tiny in-memory API behind fetch.
function stubApi(options: { listFails?: boolean; createFails?: boolean; seed?: string[]; failMore?: number } = {}) {
  // Newest first, as the API answers them.
  const items = (options.seed ?? []).map((title, index) => ({ id: index + 1, title })).reverse();
  let failures = options.failMore ?? 0;
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      // [I18N-15] What the server says is never shown.
      if (options.createFails) return json({ message: 'Internal server error' }, 500);
      items.unshift({ id: items.length + 1, ...JSON.parse(String(init.body)) });
      return json(items[0], 201);
    }
    if (options.listFails) return json({}, 502);
    const cursor = new URL(url, 'http://localhost').searchParams.get('cursor');
    if (cursor && failures-- > 0) return json({}, 502);
    // Two per page here, so that a few items make several pages.
    const rest = items.filter((item) => !cursor || item.id < Number(cursor));
    return json(page(rest.slice(0, 2), rest.length > 2 ? String(rest[1]!.id) : null));
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

// jsdom has no media queries; the toaster asks for the color scheme.
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ItemsPanel', () => {
  it('adds an item and shows it', async () => {
    stubApi();
    render(<ItemsPanel />);
    await screen.findByText(messages.items.empty);
    await userEvent.type(screen.getByLabelText(messages.items.newItem), 'Buy milk');
    await userEvent.click(screen.getByRole('button', { name: messages.items.add }));
    expect(await screen.findByText('Buy milk')).toBeTruthy();
  });

  it('says that the list is loading', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
    render(<ItemsPanel />);
    expect(screen.getByRole('status').textContent).toBe(messages.common.loading);
    expect(screen.queryByText(messages.items.empty)).toBeNull();
  });

  it('announces a saved item without repeating its title, and clears the input', async () => {
    stubApi();
    render(
      <>
        <ItemsPanel />
        <Toaster />
      </>,
    );
    await userEvent.type(screen.getByLabelText(messages.items.newItem), 'Buy milk{Enter}');
    // The toaster keeps the messages of earlier tests.
    const [toast] = await screen.findAllByText(messages.items.added);
    expect(toast!.closest('[aria-live]')).not.toBeNull();
    expect(await screen.findByText('Buy milk')).toBeTruthy();
    expect((screen.getByLabelText(messages.items.newItem) as HTMLInputElement).value).toBe('');
  });

  it('clears the input as soon as the item is saved, without waiting for the list', async () => {
    let saved = false;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        saved = true;
        return json({ id: 1, title: 'slow' }, 201);
      }
      return saved ? new Promise<Response>(() => {}) : json(page([]));
    }));
    render(<ItemsPanel />);
    await screen.findByText(messages.items.empty);
    const input = screen.getByLabelText(messages.items.newItem) as HTMLInputElement;
    await userEvent.type(input, 'slow{Enter}');
    await vi.waitFor(() => expect(input.value).toBe(''));
  });

  it('shows an item added before the first load of the list ended', async () => {
    const answers: ((response: Response) => void)[] = [];
    const items: { id: number; title: string }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        items.push({ id: 1, title: 'early' });
        return json(items[0], 201);
      }
      // The first load was asked before the save and answers after it, with the old list.
      if (!answers.length) return new Promise<Response>((resolve) => answers.push(resolve));
      return json(page(items));
    }));
    render(<ItemsPanel />);
    await userEvent.type(screen.getByLabelText(messages.items.newItem), 'early{Enter}');
    await vi.waitFor(() => expect(items).toHaveLength(1));
    answers[0]!(json(page([])));
    expect(await screen.findByText('early')).toBeTruthy();
  });

  it('does not send a blank title', async () => {
    const fetch = stubApi();
    render(<ItemsPanel />);
    await userEvent.type(screen.getByLabelText(messages.items.newItem), '   {Enter}');
    expect(fetch.mock.calls.filter(([, init]) => init?.method === 'POST')).toEqual([]);
  });

  // Both submits happen before React re-renders, so a disabled button cannot stop the second one.
  it('sends one request when submitted twice in a row', async () => {
    const fetch = stubApi();
    render(<ItemsPanel />);
    const input = screen.getByLabelText(messages.items.newItem);
    await userEvent.type(input, 'once');
    const form = input.closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(await screen.findByText('once')).toBeTruthy();
    expect(fetch.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
  });

  it('reports a failed create', async () => {
    stubApi({ createFails: true });
    render(<ItemsPanel />);
    await userEvent.type(screen.getByLabelText(messages.items.newItem), 'x{Enter}');
    expect((await screen.findByRole('alert')).textContent).toBe(messages.items.addFailed);
    // What was typed stays, so the user can try again.
    expect((screen.getByLabelText(messages.items.newItem) as HTMLInputElement).value).toBe('x');
  });

  it('[PG-04] loads more until the last page', async () => {
    const fetch = stubApi({ seed: ['one', 'two', 'three'] });
    render(<ItemsPanel />);
    await screen.findByText('three');
    expect(screen.queryByText('one')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: messages.items.loadMore }));
    expect(await screen.findByText('one')).toBeTruthy();
    expect(screen.getByText('three')).toBeTruthy();
    expect(screen.queryByRole('button', { name: messages.items.loadMore })).toBeNull();
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/items', '/api/items?cursor=2']);
  });

  it('[PG-04] offers no more on a single page', async () => {
    stubApi({ seed: ['one', 'two'] });
    render(<ItemsPanel />);
    await screen.findByText('two');
    expect(screen.queryByRole('button', { name: messages.items.loadMore })).toBeNull();
  });

  it('[PG-04] keeps the list when the next page fails, and tries again', async () => {
    // The query tries twice on its own.
    stubApi({ seed: ['one', 'two', 'three'], failMore: 2 });
    render(<ItemsPanel />);
    await screen.findByText('three');
    await userEvent.click(screen.getByRole('button', { name: messages.items.loadMore }));
    expect((await screen.findByRole('alert', undefined, { timeout: 5000 })).textContent).toBe(messages.items.loadMoreFailed);
    expect(screen.getByText('three')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: messages.items.loadMore }));
    expect(await screen.findByText('one')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('reports an unreachable API', async () => {
    stubApi({ listFails: true });
    render(<ItemsPanel />);
    const alert = await screen.findByRole('alert', undefined, { timeout: 5000 });
    expect(alert.textContent).toBe(messages.items.unreachable);
  });
});
