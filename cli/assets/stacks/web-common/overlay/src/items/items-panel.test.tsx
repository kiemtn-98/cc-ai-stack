import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Toaster } from '@/components/ui/sonner';
import { ItemsPanel } from './items-panel';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

// A tiny in-memory API behind fetch.
function stubApi(options: { listFails?: boolean; createFails?: boolean } = {}) {
  const items: { id: number; title: string }[] = [];
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      if (options.createFails) return json({}, 500);
      items.push({ id: items.length + 1, ...JSON.parse(String(init.body)) });
      return json(items.at(-1), 201);
    }
    return options.listFails ? json({}, 502) : json(items);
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
    await screen.findByText('No items yet.');
    await userEvent.type(screen.getByLabelText('New item'), 'Buy milk');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Buy milk')).toBeTruthy();
  });

  it('says that the list is loading', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
    render(<ItemsPanel />);
    expect(screen.getByRole('status').textContent).toBe('Loading…');
    expect(screen.queryByText('No items yet.')).toBeNull();
  });

  it('announces a saved item without repeating its title, and clears the input', async () => {
    stubApi();
    render(
      <>
        <ItemsPanel />
        <Toaster />
      </>,
    );
    await userEvent.type(screen.getByLabelText('New item'), 'Buy milk{Enter}');
    // The toaster keeps the messages of earlier tests.
    const [toast] = await screen.findAllByText('Item added.');
    expect(toast!.closest('[aria-live]')).not.toBeNull();
    expect(await screen.findByText('Buy milk')).toBeTruthy();
    expect((screen.getByLabelText('New item') as HTMLInputElement).value).toBe('');
  });

  it('clears the input as soon as the item is saved, without waiting for the list', async () => {
    let saved = false;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        saved = true;
        return json({ id: 1, title: 'slow' }, 201);
      }
      return saved ? new Promise<Response>(() => {}) : json([]);
    }));
    render(<ItemsPanel />);
    await screen.findByText('No items yet.');
    const input = screen.getByLabelText('New item') as HTMLInputElement;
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
      return json(items);
    }));
    render(<ItemsPanel />);
    await userEvent.type(screen.getByLabelText('New item'), 'early{Enter}');
    await vi.waitFor(() => expect(items).toHaveLength(1));
    answers[0]!(json([]));
    expect(await screen.findByText('early')).toBeTruthy();
  });

  it('does not send a blank title', async () => {
    const fetch = stubApi();
    render(<ItemsPanel />);
    await userEvent.type(screen.getByLabelText('New item'), '   {Enter}');
    expect(fetch.mock.calls.filter(([, init]) => init?.method === 'POST')).toEqual([]);
  });

  // Both submits happen before React re-renders, so a disabled button cannot stop the second one.
  it('sends one request when submitted twice in a row', async () => {
    const fetch = stubApi();
    render(<ItemsPanel />);
    const input = screen.getByLabelText('New item');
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
    await userEvent.type(screen.getByLabelText('New item'), 'x{Enter}');
    expect((await screen.findByRole('alert')).textContent).toBe('Could not add the item.');
    // What was typed stays, so the user can try again.
    expect((screen.getByLabelText('New item') as HTMLInputElement).value).toBe('x');
  });

  it('reports an unreachable API', async () => {
    stubApi({ listFails: true });
    render(<ItemsPanel />);
    const alert = await screen.findByRole('alert', undefined, { timeout: 5000 });
    expect(alert.textContent).toBe('Could not reach the API.');
  });
});
