import { QueryClient } from '@tanstack/vue-query';
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { follow } from './follow';
import { useLiveItems } from './use-live-items';

const stop = vi.fn();
vi.mock('./follow', () => ({ follow: vi.fn(() => stop) }));

describe('useLiveItems', () => {
  it('reads the items again when they changed, until the list leaves the screen', async () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const panel = mount(defineComponent({ setup: () => (useLiveItems(client), () => h('div')) }));
    const [topic, reload] = vi.mocked(follow).mock.calls[0]!;
    expect(topic).toBe('items');
    await reload();
    expect(invalidate).toHaveBeenCalledExactlyOnceWith({ queryKey: ['items'] }, { cancelRefetch: false });
    // With a request on its way it reads again after it.
    vi.spyOn(client, 'isFetching').mockReturnValue(1);
    await reload();
    expect(invalidate).toHaveBeenCalledTimes(3);
    panel.unmount();
    expect(stop).toHaveBeenCalled();
  });
});
