<!-- Shows the page to a signed-in user, and the sign-in form to everyone else. -->
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import UiAlert from '../components/ui/UiAlert.vue';
import UiButton from '../components/ui/UiButton.vue';
import { useT } from '../i18n';
import { ApiError } from '../lib/api';
import { currentUser, signOut, type User } from './api';
import AuthForm from './AuthForm.vue';
import { onSessionEnd } from './session';

/** "loading" and "unreachable" are not signed out: showing the form then would be wrong. */
type Session = 'loading' | 'unreachable' | 'signed-out' | User;

const t = useT();
const session = ref<Session>('loading');
const signOutFailed = ref(false);
const checking = computed(() => session.value === 'loading');
const user = computed(() => (typeof session.value === 'object' ? session.value : undefined));

async function read() {
  session.value = 'loading';
  session.value = await currentUser().catch((error: unknown) =>
    error instanceof ApiError && error.status === 401 ? 'signed-out' : 'unreachable',
  );
}

async function leave() {
  signOutFailed.value = false;
  try {
    await signOut();
    session.value = 'signed-out';
  } catch {
    // The cookies are still there, so the page must not claim otherwise.
    signOutFailed.value = true;
  }
}

// Not on the server: it has no cookies of the visitor to ask with.
let stop: (() => void) | undefined;
onMounted(() => {
  stop = onSessionEnd(() => {
    signOutFailed.value = false;
    session.value = 'signed-out';
  });
  void read();
});
onUnmounted(() => stop?.());
</script>

<template>
  <div class="flex flex-col gap-4">
    <p v-if="checking" role="status" class="text-muted-foreground py-6 text-center text-sm">{{ t('common.loading') }}</p>
    <div v-if="session === 'unreachable'" class="flex flex-col items-center gap-3">
      <UiAlert variant="destructive">{{ t('items.unreachable') }}</UiAlert>
      <UiButton @click="read">{{ t('error.retry') }}</UiButton>
    </div>
    <AuthForm v-if="session === 'signed-out'" @signed-in="session = $event" />
    <div v-if="user" class="flex items-center justify-end gap-3 text-sm">
      <span class="text-muted-foreground min-w-0 truncate">{{ user.email }}</span>
      <UiButton @click="leave">{{ t('auth.signOut') }}</UiButton>
    </div>
    <UiAlert v-if="signOutFailed && user" variant="destructive">{{ t('auth.signOutFailed') }}</UiAlert>
    <!--
      Rendered, hidden, while the session is checked: a server only answers 404 for a page it renders. It is removed
      once nobody is signed in, so nothing read for one user stays for the next. What it reads, the API protects.
    -->
    <div v-if="checking || user" v-show="!checking">
      <slot />
    </div>
  </div>
</template>
