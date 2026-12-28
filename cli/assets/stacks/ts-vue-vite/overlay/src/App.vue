<script setup lang="ts">
import AppErrorBoundary from './components/AppErrorBoundary.vue';
import AppShell from './components/AppShell.vue';
import FilesPanel from './files/FilesPanel.vue';
import ItemsPanel from './items/ItemsPanel.vue';
</script>

<template>
  <AppShell title="__PROJECT_NAME__">
    <AppErrorBoundary>
      <ItemsPanel />
      <FilesPanel />
    </AppErrorBoundary>
  </AppShell>
</template>
