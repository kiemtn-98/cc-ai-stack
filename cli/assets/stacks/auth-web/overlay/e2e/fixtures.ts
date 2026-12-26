// Every browser test imports from here: "test" opens the page signed in, with an account of its own.
import { randomUUID } from 'node:crypto';
import { test as base } from '@playwright/test';

export * from '@playwright/test';

export const PASSWORD = 'e2e-password-1234';
export const newEmail = () => `e2e-${randomUUID()}@example.test`;

export const test = base.extend({
  // Not named "use": the React lint rules would take it for a hook.
  storageState: async ({ playwright, baseURL }, provide) => {
    const api = await playwright.request.newContext({ baseURL, storageState: undefined });
    const response = await api.post('/api/auth/register', { data: { email: newEmail(), password: PASSWORD } });
    if (!response.ok()) throw new Error(`Could not create the test account (${response.status()}). Is AUTH_REGISTRATION closed?`);
    await provide(await api.storageState());
    await api.dispose();
  },
});
