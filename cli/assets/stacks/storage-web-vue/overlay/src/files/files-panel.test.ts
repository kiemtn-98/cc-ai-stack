import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FilesPanel from './FilesPanel.vue';
import { messages } from '../i18n';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const file = (id: number, name: string, size = 100) => ({ id, name, type: 'application/pdf', size, createdAt: '2026-01-01T00:00:00Z' });

// A tiny in-memory API behind fetch.
function stubApi(options: { seed?: ReturnType<typeof file>[]; upload?: number; broken?: string; pages?: boolean } = {}) {
  const files = [...(options.seed ?? [])];
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method === options.broken) throw new TypeError('offline');
    if (method === 'POST') {
      if (options.upload) return json({ message: 'no' }, options.upload);
      files.unshift(file(files.length + 1, new URL(url, 'http://localhost').searchParams.get('name')!));
      return json(files[0], 201);
    }
    if (method === 'DELETE') {
      files.splice(files.findIndex((item) => url.endsWith(`/${item.id}`)), 1);
      return new Response(null, { status: 204 });
    }
    if (url.endsWith('/content')) return options.broken === 'content' ? json({}, 502) : new Response('%PDF-1.7');
    const second = url.includes('cursor=');
    if (options.pages) return json(second ? { items: [file(1, 'older.pdf')], nextCursor: null } : { items: files, nextCursor: 'next' });
    return options.broken === 'list' ? json({}, 502) : json({ items: files, nextCursor: null });
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

let wrapper: VueWrapper;
const render = async () => {
  wrapper = mount(FilesPanel, { attachTo: document.body });
  await flushPromises();
};

async function choose(chosen: File) {
  const input = wrapper.get('input[type="file"]');
  Object.defineProperty(input.element, 'files', { value: [chosen], configurable: true });
  await input.trigger('change');
  await flushPromises();
}

const pdf = () => new File(['%PDF-1.7'], 'hóa đơn.pdf', { type: 'application/pdf' });
const press = async (label: string) => {
  await wrapper.get(`[aria-label="${label}"]`).trigger('click');
  await flushPromises();
};
const alert = () => wrapper.get('[role="alert"]').text();

afterEach(() => {
  wrapper.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('FilesPanel', () => {
  it('[ST-01] uploads the bytes of a file and shows it', async () => {
    const fetch = stubApi();
    await render();
    await vi.waitFor(() => expect(wrapper.text()).toContain(messages.files.empty));
    await choose(pdf());
    await vi.waitFor(() => expect(wrapper.text()).toContain('hóa đơn.pdf'));
    const [url, init] = fetch.mock.calls.find(([, call]) => call?.method === 'POST')!;
    expect(url).toBe(`/api/files?name=${encodeURIComponent('hóa đơn.pdf')}`);
    expect(init).toMatchObject({ headers: { 'content-type': 'application/octet-stream' }, body: expect.any(File) });
  });

  it.each([
    [409, 'noSpace'],
    [413, 'tooLarge'],
    [415, 'wrongType'],
    [500, 'uploadFailed'],
  ] as const)('says why an upload was refused (%d)', async (status, key) => {
    stubApi({ upload: status });
    await render();
    await choose(pdf());
    await vi.waitFor(() => expect(alert()).toBe(messages.files[key]));
  });

  it('downloads under the name of the file', async () => {
    stubApi({ seed: [file(7, 'a.pdf', 3 * 1024 * 1024)] });
    URL.createObjectURL = vi.fn(() => 'blob:a');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await render();
    await vi.waitFor(() => expect(wrapper.text()).toContain('3.0 MB'));
    await press(`${messages.files.download} a.pdf`);
    await vi.waitFor(() => expect(click).toHaveBeenCalled());
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('a.pdf');
  });

  it('deletes only after a yes', async () => {
    const fetch = stubApi({ seed: [file(1, 'a.pdf')] });
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    vi.stubGlobal('confirm', confirm);
    await render();
    await vi.waitFor(() => expect(wrapper.text()).toContain('a.pdf'));
    await press(`${messages.files.delete} a.pdf`);
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
    await press(`${messages.files.delete} a.pdf`);
    await vi.waitFor(() => expect(wrapper.text()).toContain(messages.files.empty));
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['content', messages.files.download, messages.files.downloadFailed],
    ['DELETE', messages.files.delete, messages.files.deleteFailed],
  ])('says when %s fails', async (broken, button, message) => {
    stubApi({ seed: [file(1, 'a.pdf')], broken });
    vi.stubGlobal('confirm', () => true);
    await render();
    await vi.waitFor(() => expect(wrapper.text()).toContain('a.pdf'));
    await press(`${button} a.pdf`);
    await vi.waitFor(() => expect(alert()).toBe(message));
  });

  it('says when the list cannot be read', async () => {
    stubApi({ broken: 'list' });
    await render();
    await vi.waitFor(() => expect(alert()).toBe(messages.files.unreachable), { timeout: 3000 });
  });

  it('reads the next page', async () => {
    stubApi({ pages: true, seed: [file(2, 'newer.pdf')] });
    await render();
    const more = () => wrapper.findAll('button').find((button) => button.text() === messages.files.loadMore);
    await vi.waitFor(() => expect(more()).toBeTruthy());
    await more()!.trigger('click');
    await vi.waitFor(() => expect(wrapper.text()).toContain('older.pdf'));
  });
});
