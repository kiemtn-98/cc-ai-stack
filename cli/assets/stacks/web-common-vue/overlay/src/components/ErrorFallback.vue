<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue';
import UiButton from './ui/UiButton.vue';

defineEmits<{ retry: [] }>();
</script>

<!-- Never shows the error itself: its message may hold internals. -->
<template>
  <div role="alert" class="flex flex-col items-center gap-3 py-12 text-center">
    <TriangleAlert aria-hidden="true" class="text-destructive size-8" />
    <p class="text-lg font-semibold">Something went wrong</p>
    <UiButton @click="$emit('retry')">Try again</UiButton>
  </div>
</template>
