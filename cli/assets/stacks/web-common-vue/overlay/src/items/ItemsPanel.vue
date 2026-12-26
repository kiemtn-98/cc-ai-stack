<script setup lang="ts">
import { QueryClient, useMutation, useQuery } from '@tanstack/vue-query';
import { onMounted, onUnmounted, ref } from 'vue';
import { toast } from 'vue-sonner';
import UiAlert from '../components/ui/UiAlert.vue';
import { createItem, listItems } from './api';
import ItemForm from './ItemForm.vue';
import ItemList from './ItemList.vue';

// Passed to the hooks directly, so the panel needs no plugin and works in any app and in tests.
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });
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
const { data, isPending, isError } = useQuery({ queryKey: ['items'], queryFn: listItems, enabled: ready }, queryClient);
const add = useMutation(
  {
    mutationFn: ({ title }: { title: string; clear: () => void }) => createItem(title),
    onSettled: () => {
      sending = false;
    },
    onSuccess: async (_item, { clear }) => {
      clear();
      toast.success('Item added.');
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
    <UiAlert v-if="addFailed" variant="destructive">Could not add the item.</UiAlert>
    <ItemList :items="data" :loading="isPending" :failed="isError" />
  </section>
</template>
