<script setup lang="ts">
import AppErrorBoundary from '../src/components/AppErrorBoundary.vue';
import AppShell from '../src/components/AppShell.vue';

useHead({ title: '__PROJECT_NAME__', htmlAttrs: { lang: 'en' } });
</script>

<template>
  <AppShell title="__PROJECT_NAME__">
    <AppErrorBoundary>
      <NuxtPage />
    </AppErrorBoundary>
  </AppShell>
</template>
