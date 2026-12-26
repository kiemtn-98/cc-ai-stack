<script setup lang="ts">
import { locales, names, switcherLabel, type Locale } from './config';
import { saveLocale } from './detect';
import { i18n } from './index';

const current = i18n.global.locale;

function choose(locale: Locale) {
  current.value = locale;
  document.documentElement.lang = locale;
  saveLocale(locale);
}
</script>

<template>
  <div v-if="locales.length > 1" role="group" :aria-label="switcherLabel[current]" class="flex gap-3 text-sm">
    <button
      v-for="locale in locales"
      :key="locale"
      type="button"
      :lang="locale"
      :aria-pressed="locale === current"
      class="cursor-pointer underline-offset-4 hover:underline aria-pressed:font-semibold aria-pressed:underline"
      @click="choose(locale)"
    >
      {{ names[locale] }}
    </button>
  </div>
</template>
