<script setup lang="ts">
import { computed, ref } from 'vue';
import UiAlert from '../components/ui/UiAlert.vue';
import UiButton from '../components/ui/UiButton.vue';
import UiInput from '../components/ui/UiInput.vue';
import UiSpinner from '../components/ui/UiSpinner.vue';
import { useT, type MessageKey } from '../i18n';
import { ApiError } from '../lib/api';
import { createAccount, signIn, type User } from './api';

// By status: what the server says is for developers and in one language.
const REASONS: Record<number, MessageKey> = {
  400: 'auth.invalidInput',
  401: 'auth.invalid',
  403: 'auth.closed',
  409: 'auth.taken',
  429: 'auth.tooMany',
};

const emit = defineEmits<{ signedIn: [user: User] }>();

const t = useT();
const email = ref('');
const password = ref('');
const creating = ref(false);
const busy = ref(false);
const error = ref<MessageKey>();
const title = computed(() => t(creating.value ? 'auth.createAccount' : 'auth.signIn'));

async function submit() {
  // Read before the button is disabled, so it also stops a second submit of the same tick.
  if (busy.value) return;
  busy.value = true;
  error.value = undefined;
  try {
    emit('signedIn', await (creating.value ? createAccount : signIn)({ email: email.value, password: password.value }));
  } catch (failure) {
    error.value = (failure instanceof ApiError && REASONS[failure.status]) || 'auth.failed';
  } finally {
    busy.value = false;
  }
}

function change() {
  creating.value = !creating.value;
  error.value = undefined;
}
</script>

<template>
  <form class="mx-auto flex max-w-sm flex-col gap-4" aria-labelledby="auth-title" @submit.prevent="submit">
    <h2 id="auth-title" class="text-lg font-semibold">{{ title }}</h2>
    <div class="flex flex-col gap-2">
      <label for="email" class="text-sm font-medium">{{ t('auth.email') }}</label>
      <UiInput id="email" v-model="email" name="email" type="email" autocomplete="email" required maxlength="254" />
    </div>
    <div class="flex flex-col gap-2">
      <label for="password" class="text-sm font-medium">{{ t('auth.password') }}</label>
      <UiInput
        id="password"
        v-model="password"
        name="password"
        type="password"
        :autocomplete="creating ? 'new-password' : 'current-password'"
        required
        minlength="8"
        maxlength="128"
        :aria-describedby="creating ? 'password-hint' : undefined"
      />
      <p v-if="creating" id="password-hint" class="text-muted-foreground text-sm">{{ t('auth.passwordHint') }}</p>
    </div>
    <UiAlert v-if="error" variant="destructive">{{ t(error) }}</UiAlert>
    <UiButton type="submit" :disabled="busy">
      <UiSpinner v-if="busy" />
      {{ title }}
    </UiButton>
    <button type="button" class="focus-visible:outline-ring text-sm underline underline-offset-4 focus-visible:outline-2" @click="change">
      {{ t(creating ? 'auth.haveAccount' : 'auth.noAccount') }}
    </button>
  </form>
</template>
