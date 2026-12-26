<script setup lang="ts">
import AppErrorBoundary from '../src/components/AppErrorBoundary.vue';
import AppShell from '../src/components/AppShell.vue';
import { documentHead } from '../src/i18n/head';

useHead({ title: '__PROJECT_NAME__' });
useHead(documentHead());
</script>

<template>
  <AppShell title="__PROJECT_NAME__">
    <AppErrorBoundary>
      <NuxtPage />
    </AppErrorBoundary>
  </AppShell>
</template>
