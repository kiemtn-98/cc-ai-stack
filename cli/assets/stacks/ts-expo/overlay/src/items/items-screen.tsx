import { QueryClient, QueryClientProvider, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { Alert } from '../components/ui/alert';
import { Screen } from '../components/ui/screen';
import { useT } from '../i18n';
import { createItem, listItems } from './api';
import { ItemForm } from './item-form';
import { ItemList } from './item-list';__MOBILE_LIVE_IMPORT__

function Items() {
  const t = useT();
  const queryClient = useQueryClient();__MOBILE_LIVE_HOOK__
  // isPending only updates on the next render, too late for a double tap.
  const sending = useRef(false);
  const [reloading, setReloading] = useState(false);
  const items = useInfiniteQuery({
    queryKey: ['items'],
    queryFn: ({ pageParam }) => listItems(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const add = useMutation({
    mutationFn: ({ title }: { title: string; clear: () => void }) => createItem(title),
    onSettled: () => {
      sending.current = false;
    },
    onSuccess: async (_item, { clear }) => {
      clear();
      AccessibilityInfo.announceForAccessibility(t('items.added'));
      // A first load still on its way was asked before the save: without this, its old answer would be kept.
      await queryClient.cancelQueries({ queryKey: ['items'] });
      return queryClient.invalidateQueries({ queryKey: ['items'] });
    },
  });

  return (
    <Screen>
      <ItemForm
        sending={add.isPending}
        onSubmit={(title, clear) => {
          if (sending.current) return;
          sending.current = true;
          add.mutate({ title, clear });
        }}
      />
      {add.isError && <Alert message={t('items.addFailed')} />}
      <ItemList
        items={items.data?.pages.flatMap((page) => page.items)}
        loading={items.isPending}
        failed={items.isError && !items.isFetchNextPageError}
        reloading={reloading}
        reload={() => {
          setReloading(true);
          void items.refetch().finally(() => setReloading(false));
        }}
        more={{
          available: items.hasNextPage,
          // Also while the list is read again after an addition: a new request would cancel that one.
          busy: items.isFetching,
          loading: items.isFetchingNextPage,
          failed: items.isFetchNextPageError,
          load: () => void items.fetchNextPage(),
        }}
      />
    </Screen>
  );
}

export function ItemsScreen() {
  // The client lives as long as the screen, so cached data needs no expiry timer (which would also keep Jest running).
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, gcTime: Infinity }, mutations: { gcTime: Infinity } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <Items />
    </QueryClientProvider>
  );
}
