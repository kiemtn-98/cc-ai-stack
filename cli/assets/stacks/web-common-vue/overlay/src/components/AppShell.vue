<script setup lang="ts">
import { Toaster } from 'vue-sonner';
import 'vue-sonner/style.css';

defineProps<{ title: string }>();
</script>

<!-- The frame of every screen: add navigation to the header when the app has more than one. -->
<template>
  <header class="border-b">
    <div class="mx-auto max-w-3xl px-4 py-3">
      <h1 class="wrap-anywhere text-lg font-semibold">{{ title }}</h1>
    </div>
  </header>
  <main class="mx-auto max-w-3xl px-4 py-6">
    <slot />
  </main>
  <!-- The result of an action. Errors of a form stay next to the form. -->
  <Toaster theme="system" />
</template>
