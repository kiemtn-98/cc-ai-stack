import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { messages } from '../i18n';
import { FilesPanel } from './files-panel';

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

const pdf = () => new File(['%PDF-1.7'], 'hóa đơn.pdf', { type: 'application/pdf' });
const chooser = () => screen.getByLabelText(new RegExp(messages.files.choose));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('FilesPanel', () => {
  it('[ST-01] uploads the bytes of a file and shows it', async () => {
    const fetch = stubApi();
    render(<FilesPanel />);
    await screen.findByText(messages.files.empty);
    await userEvent.upload(chooser(), pdf());
    expect(await screen.findByText('hóa đơn.pdf')).toBeTruthy();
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
    render(<FilesPanel />);
    await userEvent.upload(chooser(), pdf());
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', messages.files[key]);
  });

  it('downloads under the name of the file', async () => {
    stubApi({ seed: [file(7, 'a.pdf', 3 * 1024 * 1024)] });
    URL.createObjectURL = vi.fn(() => 'blob:a');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<FilesPanel />);
    await userEvent.click(await screen.findByRole('button', { name: `${messages.files.download} a.pdf` }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe('a.pdf');
    expect(screen.getByText('3.0 MB')).toBeTruthy();
  });

  it('deletes only after a yes', async () => {
    const fetch = stubApi({ seed: [file(1, 'a.pdf')] });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<FilesPanel />);
    const button = await screen.findByRole('button', { name: `${messages.files.delete} a.pdf` });
    await userEvent.click(button);
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
    await userEvent.click(button);
    await screen.findByText(messages.files.empty);
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['content', messages.files.download, messages.files.downloadFailed],
    ['DELETE', messages.files.delete, messages.files.deleteFailed],
  ])('says when %s fails', async (broken, button, message) => {
    stubApi({ seed: [file(1, 'a.pdf')], broken });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<FilesPanel />);
    await userEvent.click(await screen.findByRole('button', { name: `${button} a.pdf` }));
    expect((await screen.findByRole('alert')).textContent).toBe(message);
  });

  it('says when the list cannot be read, and reads the next page', async () => {
    stubApi({ broken: 'list' });
    render(<FilesPanel />);
    expect((await screen.findByRole('alert', {}, { timeout: 3000 })).textContent).toBe(messages.files.unreachable);
    cleanup();
    stubApi({ pages: true, seed: [file(2, 'newer.pdf')] });
    render(<FilesPanel />);
    await userEvent.click(await screen.findByRole('button', { name: messages.files.loadMore }));
    expect(await screen.findByText('older.pdf')).toBeTruthy();
  });
});
