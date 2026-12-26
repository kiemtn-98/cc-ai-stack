import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import AuthGate from './AuthGate.vue';

it('shows the page', () => {
  expect(mount(AuthGate, { slots: { default: 'page' } }).text()).toBe('page');
});
