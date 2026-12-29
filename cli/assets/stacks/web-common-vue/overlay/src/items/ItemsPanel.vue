<script setup lang="ts">
import { QueryClient, useInfiniteQuery, useMutation } from '@tanstack/vue-query';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { toast } from 'vue-sonner';
import UiAlert from '../components/ui/UiAlert.vue';
import { useT } from '../i18n';__LIVE_ITEMS_IMPORT__
import { createItem, listItems } from './api';
import ItemForm from './ItemForm.vue';
import ItemList from './ItemList.vue';

const t = useT();
// Passed to the hooks directly, so the panel needs no plugin and works in any app and in tests.
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });__LIVE_ITEMS_HOOK__
// A server-rendered page is visible before it works: typing or submitting then would be lost.
const ready = ref(false);
onMounted(() => {
  queryClient.mount();
  ready.value = true;
});
onUnmounted(() => queryClient.unmount());

// Set at once, before the button is disabled by the next render: too late for a double click.
let sending = false;
// Not on the server either, where the relative URL of the API cannot be fetched.
const { data, isPending, isError, isFetching, isFetchingNextPage, isFetchNextPageError, hasNextPage, fetchNextPage } =
  useInfiniteQuery(
    {
      queryKey: ['items'],
      queryFn: ({ pageParam }) => listItems(pageParam),
      initialPageParam: undefined as string | undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
      enabled: ready,
    },
    queryClient,
  );
const items = computed(() => data.value?.pages.flatMap((page) => page.items));
const add = useMutation(
  {
    mutationFn: ({ title }: { title: string; clear: () => void }) => createItem(title),
    onSettled: () => {
      sending = false;
    },
    onSuccess: async (_item, { clear }) => {
      clear();
      toast.success(t('items.added'));
      // A first load still on its way was asked before the save: without this, its old answer would be kept.
      await queryClient.cancelQueries({ queryKey: ['items'] });
      return queryClient.invalidateQueries({ queryKey: ['items'] });
    },
  },
  queryClient,
);
const { isPending: isAdding, isError: addFailed } = add;

function submit(title: string, clear: () => void) {
  if (sending) return;
  sending = true;
  add.mutate({ title, clear });
}
</script>

<template>
  <section class="flex flex-col gap-4">
    <ItemForm :ready="ready" :sending="isAdding" @submit="submit" />
    <UiAlert v-if="addFailed" variant="destructive">{{ t('items.addFailed') }}</UiAlert>
    <!-- "busy" also while the list is read again after an addition: a new request would cancel that one. -->
    <ItemList
      :items="items"
      :loading="isPending"
      :failed="isError && !isFetchNextPageError"
      :has-more="hasNextPage"
      :busy="isFetching"
      :loading-more="isFetchingNextPage"
      :more-failed="isFetchNextPageError"
      @load-more="fetchNextPage()"
    />
  </section>
</template>
