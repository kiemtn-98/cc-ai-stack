<script setup lang="ts">
import type { NuxtError } from '#app';
import ErrorFallback from '../src/components/ErrorFallback.vue';

// Shown in place of the whole app: for an unknown address and for errors no screen caught.
const props = defineProps<{ error: NuxtError }>();
const notFound = computed(() => props.error.statusCode === 404);
</script>

<template>
  <main class="mx-auto max-w-3xl px-4 py-6">
    <div v-if="notFound" class="flex flex-col items-center gap-3 py-12 text-center">
      <p class="text-lg font-semibold">Page not found</p>
      <a href="/" class="underline underline-offset-4">Back to the home page</a>
    </div>
    <ErrorFallback v-else @retry="clearError({ redirect: '/' })" />
  </main>
</template>
