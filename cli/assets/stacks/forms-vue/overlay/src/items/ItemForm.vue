<script setup lang="ts">
import { Plus } from '@lucide/vue';
import { useForm } from '@tanstack/vue-form';
import { useTemplateRef } from 'vue';
import UiButton from '../components/ui/UiButton.vue';
import UiInput from '../components/ui/UiInput.vue';
import UiSpinner from '../components/ui/UiSpinner.vue';
import { useT, type MessageKey } from '../i18n';
import { itemSchema } from './schema';

defineProps<{ ready: boolean; sending: boolean }>();
// "clear" empties the form; call it once the item is saved.
const emit = defineEmits<{ submit: [title: string, clear: () => void] }>();

const t = useT();
const element = useTemplateRef('element');
const form = useForm({
  defaultValues: { title: '' },
  validators: { onSubmit: itemSchema },
  // Checked on submit only: typing again takes the error away until the next submit.
  onSubmit: ({ value }) => emit('submit', itemSchema.parse(value).title, () => form.reset()),
  onSubmitInvalid: () => element.value?.querySelector('input')?.focus(),
});
</script>

<template>
  <form ref="element" novalidate @submit.prevent="form.handleSubmit()">
    <form.Field name="title">
      <template #default="{ field, state }">
        <div class="flex flex-col gap-2">
          <label for="title" class="text-sm font-medium">{{ t('items.newItem') }}</label>
          <!-- The button shares the row of the input, so an error below cannot move it. -->
          <div class="flex gap-2">
            <UiInput
              id="title"
              maxlength="200"
              :model-value="state.value"
              :disabled="!ready"
              :aria-invalid="state.meta.errors.length > 0"
              :aria-describedby="state.meta.errors.length ? 'title-error' : undefined"
              @update:model-value="(value) => field.handleChange(String(value))"
            />
            <UiButton type="submit" :disabled="!ready || sending">
              <UiSpinner v-if="sending" />
              <Plus v-else aria-hidden="true" />
              {{ t('items.add') }}
            </UiButton>
          </div>
          <div v-if="state.meta.errors.length" id="title-error" role="alert" class="text-destructive text-sm">
            {{ t(state.meta.errors[0]?.message as MessageKey) }}
          </div>
        </div>
      </template>
    </form.Field>
  </form>
</template>
