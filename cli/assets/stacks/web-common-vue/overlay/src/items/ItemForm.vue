<script setup lang="ts">
import { Plus } from '@lucide/vue';
import { ref } from 'vue';
import UiButton from '../components/ui/UiButton.vue';
import UiInput from '../components/ui/UiInput.vue';
import UiSpinner from '../components/ui/UiSpinner.vue';
import { useT } from '../i18n';

defineProps<{ ready: boolean; sending: boolean }>();
// "clear" empties the form; call it once the item is saved.
const emit = defineEmits<{ submit: [title: string, clear: () => void] }>();

const t = useT();
const title = ref('');

function submit() {
  const value = title.value.trim();
  if (value) emit('submit', value, () => (title.value = ''));
}
</script>

<template>
  <form class="flex items-end gap-2" @submit.prevent="submit">
    <div class="flex min-w-0 flex-1 flex-col gap-2">
      <label for="title" class="text-sm font-medium">{{ t('items.newItem') }}</label>
      <UiInput id="title" v-model="title" maxlength="200" :disabled="!ready" />
    </div>
    <UiButton type="submit" :disabled="!ready || sending">
      <UiSpinner v-if="sending" />
      <Plus v-else aria-hidden="true" />
      {{ t('items.add') }}
    </UiButton>
  </form>
</template>
