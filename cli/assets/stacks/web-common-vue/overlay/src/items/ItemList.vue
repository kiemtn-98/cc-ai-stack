<script setup lang="ts">
import UiAlert from '../components/ui/UiAlert.vue';
import UiButton from '../components/ui/UiButton.vue';
import UiCard from '../components/ui/UiCard.vue';
import UiSkeleton from '../components/ui/UiSkeleton.vue';
import UiSpinner from '../components/ui/UiSpinner.vue';
import { useT } from '../i18n';
import type { Item } from './api';

defineProps<{
  items?: Item[];
  loading: boolean;
  failed: boolean;
  /** The pages after the ones shown. */
  hasMore?: boolean;
  busy: boolean;
  loadingMore: boolean;
  moreFailed: boolean;
}>();
defineEmits<{ loadMore: [] }>();
const t = useT();
</script>

<template>
  <UiAlert v-if="failed" variant="destructive">{{ t('items.unreachable') }}</UiAlert>
  <div v-if="loading" role="status" class="flex flex-col gap-2">
    <span class="sr-only">{{ t('common.loading') }}</span>
    <UiSkeleton class="h-9" />
    <UiSkeleton class="h-9" />
    <UiSkeleton class="h-9" />
  </div>
  <p v-if="items && items.length === 0" class="text-muted-foreground py-6 text-center text-sm">{{ t('items.empty') }}</p>
  <UiCard v-if="items?.length">
    <table class="w-full text-sm">
      <thead>
        <tr class="border-b">
          <th class="text-muted-foreground p-2 text-left font-medium">{{ t('items.title') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="item in items" :key="item.id" class="border-b last:border-0">
          <td class="wrap-anywhere p-2">{{ item.title }}</td>
        </tr>
      </tbody>
    </table>
  </UiCard>
  <UiAlert v-if="moreFailed" variant="destructive">{{ t('items.loadMoreFailed') }}</UiAlert>
  <UiButton v-if="hasMore" class="self-center" :disabled="busy" @click="$emit('loadMore')">
    <UiSpinner v-if="loadingMore" aria-hidden="true" />
    {{ t('items.loadMore') }}
  </UiButton>
</template>
