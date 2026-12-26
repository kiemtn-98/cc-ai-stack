<script setup lang="ts">
withDefaults(defineProps<{ variant?: 'default' | 'destructive' }>(), { variant: 'default' });
</script>

<template>
  <div role="alert" class="bg-card rounded-lg border px-3 py-2 text-sm" :class="{ 'text-destructive': variant === 'destructive' }">
    <slot />
  </div>
</template>
