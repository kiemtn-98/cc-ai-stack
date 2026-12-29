import type { QueryClient } from '@tanstack/vue-query';
import { onMounted, onUnmounted } from 'vue';
import { follow } from './follow';

/** Keeps the list of items up to date while it is on the screen. */
export function useLiveItems(client: QueryClient): void {
  let stop: (() => void) | undefined;
  // Mounted: never while the page is rendered on the server.
  onMounted(() => {
    stop = follow('items', async () => {
      const filters = { queryKey: ['items'] };
      // A request on its way, for a further page for example, is let finish rather than cancelled. It was asked
      // before the change, so the list is then read once more.
      const busy = client.isFetching(filters) > 0;
      await client.invalidateQueries(filters, { cancelRefetch: false });
      if (busy) await client.invalidateQueries(filters, { cancelRefetch: false });
    });
  });
  onUnmounted(() => stop?.());
}
