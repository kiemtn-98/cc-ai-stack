<script setup lang="ts">
const model = defineModel<string>();
</script>

<template>
  <input
    v-model="model"
    class="border-input focus-visible:outline-ring aria-invalid:border-destructive h-9 w-full min-w-0 rounded-md border bg-transparent px-3 text-base focus-visible:outline-2 disabled:opacity-50 sm:text-sm"
  />
</template>
