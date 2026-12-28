import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { follow } from './follow';
import { useLiveItems } from './use-live-items';

const stop = vi.fn();
vi.mock('./follow', () => ({ follow: vi.fn(() => stop) }));

describe('useLiveItems', () => {
  it('reads the items again when they changed, until the list leaves the screen', async () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const hook = renderHook(() => useLiveItems(), { wrapper });
    const [topic, reload] = vi.mocked(follow).mock.calls[0]!;
    expect(topic).toBe('items');
    await reload();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['items'] });
    hook.unmount();
    expect(stop).toHaveBeenCalled();
  });
});
