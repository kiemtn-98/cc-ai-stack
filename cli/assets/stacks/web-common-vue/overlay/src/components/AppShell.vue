<script setup lang="ts">
import { Toaster } from 'vue-sonner';
import 'vue-sonner/style.css';
import AuthGate from '../auth/AuthGate.vue';
import LanguageSwitcher from '../i18n/LanguageSwitcher.vue';

defineProps<{ title: string }>();
</script>

<!-- The frame of every screen: add navigation to the header when the app has more than one. -->
<template>
  <header class="border-b">
    <div class="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
      <h1 class="wrap-anywhere min-w-0 text-lg font-semibold">{{ title }}</h1>
      <LanguageSwitcher />
    </div>
  </header>
  <main class="mx-auto max-w-3xl px-4 py-6">
    <AuthGate>
      <slot />
    </AuthGate>
  </main>
  <!-- The result of an action. Errors of a form stay next to the form. -->
  <Toaster theme="system" />
</template>
