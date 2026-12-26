<script setup lang="ts">
import { useSwitchLocalePath } from '#i18n';
import { useI18n } from 'vue-i18n';
import { locales, names, switcherLabel, type Locale } from './config';

const { locale: current } = useI18n();
const pathIn = useSwitchLocalePath();
</script>

<template>
  <nav v-if="locales.length > 1" :aria-label="switcherLabel[current as Locale]" class="flex gap-3 text-sm">
    <NuxtLink
      v-for="locale in locales"
      :key="locale"
      :to="pathIn(locale)"
      :hreflang="locale"
      :lang="locale"
      :aria-current="locale === current ? 'true' : undefined"
      class="underline-offset-4 hover:underline aria-[current]:font-semibold aria-[current]:underline"
    >
      {{ names[locale] }}
    </NuxtLink>
  </nav>
</template>
