<script setup lang="ts">
import { QueryClient, useInfiniteQuery, useMutation } from '@tanstack/vue-query';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import UiAlert from '../components/ui/UiAlert.vue';
import UiButton from '../components/ui/UiButton.vue';
import UiSpinner from '../components/ui/UiSpinner.vue';
import { useT, type MessageKey } from '../i18n';
import { ApiError } from '../lib/api';
import { deleteFile, downloadFile, listFiles, uploadFile, type StoredFile } from './api';

const t = useT();
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 }, mutations: { retry: false } } });
// A server-rendered page is visible before it works: a file chosen then would be lost.
const ready = ref(false);
onMounted(() => {
  queryClient.mount();
  ready.value = true;
});
onUnmounted(() => queryClient.unmount());

// Not on the server either, where the relative URL of the API cannot be fetched.
const { data, isError: listFailed, isFetching, hasNextPage, fetchNextPage } = useInfiniteQuery(
  {
    queryKey: ['files'],
    queryFn: ({ pageParam }) => listFiles(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: ready,
  },
  queryClient,
);
const items = computed(() => data.value?.pages.flatMap((page) => page.items));
const reload = () => queryClient.invalidateQueries({ queryKey: ['files'] });
const { mutate: upload, isPending: uploading, isError: uploadFailed, error: uploadError } = useMutation(
  { mutationFn: uploadFile, onSuccess: reload },
  queryClient,
);
const { mutate: remove, isPending: removing, isError: removeFailed } = useMutation(
  { mutationFn: (file: StoredFile) => deleteFile(file.id), onSettled: reload },
  queryClient,
);
const { mutate: download, isError: downloadFailed } = useMutation({ mutationFn: save }, queryClient);

// What the server says is never shown: each refusal has its own text.
const REFUSALS: Record<number, MessageKey> = { 409: 'files.noSpace', 413: 'files.tooLarge', 415: 'files.wrongType' };
const problem = computed<MessageKey | undefined>(() => {
  if (uploadFailed.value) {
    const error = uploadError.value;
    return (error instanceof ApiError ? REFUSALS[error.status] : undefined) ?? 'files.uploadFailed';
  }
  if (downloadFailed.value) return 'files.downloadFailed';
  if (removeFailed.value) return 'files.deleteFailed';
  return listFailed.value ? 'files.unreachable' : undefined;
});

const sizeText = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** A link would not renew an expired session, so the file is fetched and then handed to the browser. */
async function save({ id, name }: StoredFile): Promise<void> {
  const url = URL.createObjectURL(await downloadFile(id));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function choose(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  // So that choosing the same file again is a change.
  input.value = '';
  if (file) upload(file);
}

function confirmRemove(file: StoredFile) {
  if (window.confirm(t('files.deleteConfirm', { name: file.name }))) remove(file);
}
</script>

<template>
  <section aria-labelledby="files-title" class="mt-8 flex flex-col gap-3">
    <h2 id="files-title" class="text-lg font-semibold">{{ t('files.title') }}</h2>
    <label class="flex flex-col gap-1 text-sm font-medium">
      {{ t('files.choose') }}
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp,application/pdf"
        class="min-h-11 text-sm font-normal"
        :disabled="!ready || uploading"
        @change="choose"
      />
      <span class="text-muted-foreground font-normal">{{ t('files.hint') }}</span>
    </label>
    <p v-if="uploading" role="status" class="flex items-center gap-2 text-sm">
      <UiSpinner aria-hidden="true" />
      {{ t('files.uploading') }}
    </p>
    <UiAlert v-if="problem" variant="destructive">{{ t(problem) }}</UiAlert>
    <p v-if="items && items.length === 0" class="text-muted-foreground py-6 text-center text-sm">{{ t('files.empty') }}</p>
    <ul v-if="items?.length" class="divide-y rounded-xl border">
      <li v-for="file in items" :key="file.id" class="flex flex-wrap items-center gap-2 px-4 py-2">
        <span class="wrap-anywhere min-w-56 flex-1">{{ file.name }}</span>
        <span class="text-muted-foreground text-sm">{{ sizeText(file.size) }}</span>
        <UiButton variant="outline" :aria-label="`${t('files.download')} ${file.name}`" @click="download(file)">
          {{ t('files.download') }}
        </UiButton>
        <UiButton variant="outline" :aria-label="`${t('files.delete')} ${file.name}`" :disabled="removing" @click="confirmRemove(file)">
          {{ t('files.delete') }}
        </UiButton>
      </li>
    </ul>
    <UiButton v-if="hasNextPage" class="self-center" :disabled="isFetching" @click="fetchNextPage()">
      {{ t('files.loadMore') }}
    </UiButton>
  </section>
</template>
