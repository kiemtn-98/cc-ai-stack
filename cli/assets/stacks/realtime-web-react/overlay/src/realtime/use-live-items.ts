import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { follow } from './follow';

/** Keeps the list of items up to date while it is on the screen. */
export function useLiveItems(): void {
  const client = useQueryClient();
  useEffect(
    () =>
      follow('items', async () => {
        const filters = { queryKey: ['items'] };
        // A request on its way, for a further page for example, is let finish rather than cancelled. It was asked
        // before the change, so the list is then read once more.
        const busy = client.isFetching(filters) > 0;
        await client.invalidateQueries(filters, { cancelRefetch: false });
        if (busy) await client.invalidateQueries(filters, { cancelRefetch: false });
      }),
    [client],
  );
}
