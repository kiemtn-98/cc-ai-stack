'use client';

import { QueryClient, QueryClientProvider, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useT } from '@/i18n';__LIVE_ITEMS_IMPORT__
import { createItem, listItems } from './api';
import { ItemForm } from './item-form';
import { ItemList } from './item-list';

function Items() {
  const t = useT();
  const queryClient = useQueryClient();__LIVE_ITEMS_HOOK__
  // isPending only updates on the next render, too late for a double click.
  const sending = useRef(false);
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
      toast.success(t('items.added'));
      // A first load still on its way was asked before the save: without this, its old answer would be kept.
      await queryClient.cancelQueries({ queryKey: ['items'] });
      return queryClient.invalidateQueries({ queryKey: ['items'] });
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <ItemForm
        sending={add.isPending}
        onSubmit={(title, clear) => {
          if (sending.current) return;
          sending.current = true;
          add.mutate({ title, clear });
        }}
      />
      {add.isError && (
        <Alert variant="destructive">
          <AlertDescription>{t('items.addFailed')}</AlertDescription>
        </Alert>
      )}
      <ItemList
        items={items.data?.pages.flatMap((page) => page.items)}
        loading={items.isPending}
        failed={items.isError && !items.isFetchNextPageError}
        more={{
          available: items.hasNextPage,
          // Also while the list is read again after an addition: a new request would cancel that one.
          busy: items.isFetching,
          loading: items.isFetchingNextPage,
          failed: items.isFetchNextPageError,
          load: () => void items.fetchNextPage(),
        }}
      />
    </div>
  );
}

export function ItemsPanel() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }));
  return (
    <QueryClientProvider client={client}>
      <Items />
    </QueryClientProvider>
  );
}
