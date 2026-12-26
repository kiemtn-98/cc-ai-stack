import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { Toaster } from 'vue-sonner';
import ItemsPanel from './ItemsPanel.vue';
import { messages } from '../i18n';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

type Item = { id: number; title: string };
type Options = { items?: Item[]; listFails?: boolean; createStatus?: number; offline?: boolean; failMore?: number };

const page = (items: unknown[], nextCursor: string | null = null) => ({ items, nextCursor });

// A tiny in-memory API behind fetch.
function stubApi({ items = [], listFails, createStatus, offline, failMore = 0 }: Options = {}) {
  let failures = failMore;
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      if (offline) throw new TypeError('fetch failed');
      // [I18N-15] What the server says is never shown.
      if (createStatus) return json({ message: 'Internal server error' }, createStatus);
      items.unshift({ id: items.length + 1, ...JSON.parse(String(init.body)) });
      return json(items[0], 201);
    }
    if (listFails) return json({}, 502);
    const cursor = new URL(url, 'http://localhost').searchParams.get('cursor');
    if (cursor && failures-- > 0) return json({}, 502);
    // Two per page here, so that a few items make several pages.
    const rest = items.filter((item) => !cursor || item.id < Number(cursor));
    return json(page(rest.slice(0, 2), rest.length > 2 ? String(rest[1]!.id) : null));
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

let wrapper: VueWrapper;
// The controls are enabled one render after mounting.
const render = async () => {
  wrapper = mount(ItemsPanel, { attachTo: document.body });
  await nextTick();
};
const posts = (fetch: ReturnType<typeof stubApi>) => fetch.mock.calls.filter(([, init]) => init?.method === 'POST');
const shows = (text: string) => vi.waitFor(() => expect(wrapper.text()).toContain(text), { timeout: 5000 });
const submit = async (title: string) => {
  await wrapper.get('input').setValue(title);
  await wrapper.get('form').trigger('submit');
};

// jsdom has no media queries; the toaster asks for the color scheme.
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});

afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
});

describe('ItemsPanel', () => {
  it('says when there are no items', async () => {
    stubApi();
    await render();
    await shows(messages.items.empty);
  });

  it('says that the list is loading', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
    await render();
    expect(wrapper.get('[role="status"]').text()).toBe(messages.common.loading);
    expect(wrapper.text()).not.toContain(messages.items.empty);
  });

  it('announces a saved item without repeating its title', async () => {
    stubApi();
    const toaster = mount(Toaster, { attachTo: document.body });
    await render();
    await submit('Buy milk');
    await vi.waitFor(() => expect(document.querySelector('[aria-live]')?.textContent).toContain(messages.items.added));
    expect(document.querySelector('[aria-live]')!.textContent).not.toContain('Buy milk');
    toaster.unmount();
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
    await render();
    await shows(messages.items.empty);
    await submit('slow');
    await vi.waitFor(() => expect(wrapper.get('input').element.value).toBe(''));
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
    await render();
    await submit('early');
    await vi.waitFor(() => expect(items).toHaveLength(1));
    answers[0]!(json(page([])));
    await shows('early');
  });

  it('shows the items of the API', async () => {
    stubApi({ items: [{ id: 1, title: 'Buy milk' }] });
    await render();
    await shows('Buy milk');
    expect(wrapper.text()).not.toContain(messages.items.empty);
  });

  it('sends the trimmed title, clears the input and shows the item', async () => {
    const fetch = stubApi();
    await render();
    await submit('  first  ');
    await shows('first');
    expect(posts(fetch).map(([, init]) => init?.body)).toEqual(['{"title":"first"}']);
    expect(wrapper.get('input').element.value).toBe('');
  });

  // Both submits happen before Vue re-renders, so a disabled button cannot stop the second one.
  it('sends one request when submitted twice in a row', async () => {
    const fetch = stubApi();
    await render();
    await wrapper.get('input').setValue('once');
    void wrapper.get('form').trigger('submit');
    await wrapper.get('form').trigger('submit');
    await shows('once');
    expect(posts(fetch)).toHaveLength(1);
  });

  it('does not send a blank title and limits its length', async () => {
    const fetch = stubApi();
    await render();
    await submit('   ');
    await flushPromises();
    expect(posts(fetch)).toEqual([]);
    expect(wrapper.get('input').attributes('maxlength')).toBe('200');
  });

  it.each([
    ['a rejected title', { createStatus: 400 }],
    ['a lost connection', { offline: true }],
  ])('reports %s and lets the user try again', async (_, options) => {
    stubApi(options);
    await render();
    await submit('x');
    await vi.waitFor(() => expect(wrapper.get('[role="alert"]').text()).toBe(messages.items.addFailed));
    expect(wrapper.get('button').element.disabled).toBe(false);
    // What was typed stays, so the user can try again.
    expect(wrapper.get('input').element.value).toBe('x');
  });

  // Newest first, as the API answers them.
  const three = () => [{ id: 3, title: 'three' }, { id: 2, title: 'two' }, { id: 1, title: 'one' }];
  const loadMore = () => wrapper.findAll('button').find((button) => button.text() === messages.items.loadMore);

  it('[PG-04] loads more until the last page', async () => {
    const fetch = stubApi({ items: three() });
    await render();
    await shows('three');
    expect(wrapper.text()).not.toContain('one');
    await loadMore()!.trigger('click');
    await shows('one');
    expect(wrapper.text()).toContain('three');
    expect(loadMore()).toBeUndefined();
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/items', '/api/items?cursor=2']);
  });

  it('[PG-04] offers no more on a single page', async () => {
    stubApi({ items: three().slice(1) });
    await render();
    await shows('two');
    expect(loadMore()).toBeUndefined();
  });

  it('[PG-04] keeps the list when the next page fails, and tries again', async () => {
    // The query tries twice on its own.
    stubApi({ items: three(), failMore: 2 });
    await render();
    await shows('three');
    await loadMore()!.trigger('click');
    await shows(messages.items.loadMoreFailed);
    expect(wrapper.text()).toContain('three');
    expect(wrapper.text()).not.toContain(messages.items.unreachable);
    await loadMore()!.trigger('click');
    await shows('one');
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  });

  it('reports an unreachable API', async () => {
    stubApi({ listFails: true });
    await render();
    await shows(messages.items.unreachable);
  });

  it('shows a title with HTML as text', async () => {
    stubApi({ items: [{ id: 1, title: '<img src=x onerror=alert(1)>' }] });
    await render();
    await shows('<img src=x onerror=alert(1)>');
    expect(wrapper.find('img').exists()).toBe(false);
  });
});
