<script setup lang="ts">
import { onErrorCaptured, ref } from 'vue';
import { reportRenderError } from '../report-error';
import ErrorFallback from './ErrorFallback.vue';

// Keeps the frame of the app when a screen fails.
const failed = ref(false);
// Vue names the source of an error in development and links to its code in production.
const fromEventHandler = (source: string) => /event handler$|#runtime-[56]$/.test(source);

onErrorCaptured((error, _instance, source) => {
  // An error of server rendering goes on: the framework answers with its error page and reports it.
  if (typeof window === 'undefined') return true;
  // A failing click leaves the screen alone, and a fatal error belongs to the error page of the framework.
  if (fromEventHandler(source) || (error as { fatal?: boolean }).fatal) return true;
  failed.value = true;
  // Stopping the error here also keeps Vue from printing it.
  console.error(error);
  reportRenderError(error);
  return false;
});
</script>

<template>
  <ErrorFallback v-if="failed" @retry="failed = false" />
  <slot v-else />
</template>
