import { mount, RouterLinkStub } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from 'vue-i18n';
import LanguageSwitcher from './LanguageSwitcher.vue';
import { locales, names, switcherLabel, type Locale } from './config';

afterEach(() => vi.unstubAllGlobals());

// Nuxt imports useSwitchLocalePath and NuxtLink by itself, so here they are given by hand.
const render = (locale: Locale) => {
  vi.stubGlobal('useSwitchLocalePath', () => (code: Locale) => `/${code}`);
  return mount(LanguageSwitcher, {
    global: { plugins: [createI18n({ legacy: false, locale })], components: { NuxtLink: RouterLinkStub } },
  });
};

describe('language switcher', () => {
  it.each(locales)('offers every language by its own name and marks the current one (%s)', (current) => {
    const wrapper = render(current);
    // With one language there is nothing to switch.
    if (locales.length < 2) return expect(wrapper.find('nav').exists()).toBe(false);
    expect(wrapper.get('nav').attributes('aria-label')).toBe(switcherLabel[current]);
    const links = wrapper.findAllComponents(RouterLinkStub);
    expect(links.map((link) => [link.text(), link.props('to'), link.attributes('aria-current')])).toEqual(
      locales.map((code) => [names[code], `/${code}`, code === current ? 'true' : undefined]),
    );
  });
});
