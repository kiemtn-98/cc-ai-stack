import { QueryClient } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react-native';
import { follow } from './follow';
import { useLiveItems } from './use-live-items';

jest.mock('./follow', () => ({ follow: jest.fn(() => jest.fn()) }));

describe('useLiveItems', () => {
  it('reads the items again when they changed, until the list leaves the screen', async () => {
    const client = new QueryClient();
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const list = await renderHook(() => useLiveItems(client));
    const [topic, reload] = jest.mocked(follow).mock.calls[0]!;
    expect(topic).toBe('items');
    await reload();
    expect(invalidate).toHaveBeenCalledTimes(1);
    // With a request on its way it reads again after it.
    jest.spyOn(client, 'isFetching').mockReturnValue(1);
    await reload();
    expect(invalidate).toHaveBeenCalledTimes(3);
    await list.unmount();
    expect(jest.mocked(follow).mock.results[0]!.value).toHaveBeenCalled();
  });
});
