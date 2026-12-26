<script setup lang="ts">
import type { NuxtError } from '#app';
import ErrorFallback from '../src/components/ErrorFallback.vue';
import { useT } from '../src/i18n';
import { documentHead, useHomePath } from '../src/i18n/head';

// Shown in place of the whole app: for an unknown address and for errors no screen caught.
const props = defineProps<{ error: NuxtError }>();
const t = useT();
useHead(documentHead());
const home = useHomePath();
const notFound = computed(() => props.error.statusCode === 404);
</script>

<template>
  <main class="mx-auto max-w-3xl px-4 py-6">
    <div v-if="notFound" class="flex flex-col items-center gap-3 py-12 text-center">
      <p class="text-lg font-semibold">{{ t('notFound.title') }}</p>
      <a :href="home" class="underline underline-offset-4">{{ t('notFound.home') }}</a>
    </div>
    <ErrorFallback v-else @retry="clearError({ redirect: home })" />
  </main>
</template>
