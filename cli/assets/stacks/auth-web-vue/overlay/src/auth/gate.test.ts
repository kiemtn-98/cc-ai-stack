import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { messages } from '../i18n';
import AuthGate from './AuthGate.vue';
import { renewSession } from './session';

type Answer = number | 'offline';
const user = { id: 1, email: 'a@example.test' };

// The answers of the API, by path; what is not listed answers 401.
function server(answers: Record<string, Answer>) {
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    // Recorded with the call, for the tests that read what was sent.
    void init;
    const status = answers[url] ?? 401;
    if (status === 'offline') throw new TypeError('offline');
    return new Response(status === 204 ? null : JSON.stringify(status < 300 ? user : {}), { status });
  });
  vi.stubGlobal('fetch', fetch);
  return { answers, fetch };
}

let wrapper: VueWrapper;
const show = async () => {
  wrapper = mount(AuthGate, { slots: { default: '<p id="page">the page</p>' }, attachTo: document.body });
  await flushPromises();
  return wrapper;
};
const button = (name: string) => wrapper.findAll('button').find((found) => found.text() === name)!;
const press = async (name: string) => {
  await button(name).trigger('click');
  await flushPromises();
};
const submit = async () => {
  await wrapper.get('#email').setValue(user.email);
  await wrapper.get('#password').setValue('long-enough');
  await wrapper.get('form').trigger('submit');
  await flushPromises();
};
const page = () => wrapper.find('#page');

afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
});

describe('AuthGate', () => {
  it('[C-WEB-01] shows the form, not the page, to someone who is not signed in', async () => {
    server({});
    wrapper = mount(AuthGate, { slots: { default: '<p id="page">the page</p>' }, attachTo: document.body });
    await wrapper.vm.$nextTick();
    expect(wrapper.get('[role="status"]').text()).toBe(messages.common.loading);
    // Rendered already, so that a server can answer 404 for it, but not shown.
    expect(page().isVisible()).toBe(false);
    await flushPromises();
    expect(wrapper.find('#email').exists()).toBe(true);
    expect(page().exists()).toBe(false);
  });

  it('shows the page and the account to someone who is', async () => {
    server({ '/api/auth/me': 200 });
    await show();
    expect(wrapper.text()).toContain(user.email);
    expect(page().isVisible()).toBe(true);
  });

  it('signs in and then out', async () => {
    const { fetch } = server({ '/api/auth/login': 200, '/api/auth/logout': 204 });
    await show();
    await submit();
    expect(page().exists()).toBe(true);
    const [, init] = fetch.mock.calls.find(([url]) => url === '/api/auth/login')!;
    expect(JSON.parse(String(init!.body))).toEqual({ email: user.email, password: 'long-enough' });
    await press(messages.auth.signOut);
    expect(wrapper.find('#email').exists()).toBe(true);
    expect(page().exists()).toBe(false);
  });

  it('creates an account', async () => {
    server({ '/api/auth/register': 201 });
    await show();
    await press(messages.auth.noAccount);
    expect(wrapper.text()).toContain(messages.auth.passwordHint);
    await submit();
    expect(page().exists()).toBe(true);
  });

  it.each([
    [400, 'invalidInput'],
    [401, 'invalid'],
    [403, 'closed'],
    [409, 'taken'],
    [429, 'tooMany'],
    [500, 'failed'],
    ['offline', 'failed'],
  ] as const)('[C-WEB-05] explains a refusal with %s', async (status, key) => {
    server({ '/api/auth/login': status });
    await show();
    await submit();
    expect(wrapper.get('[role="alert"]').text()).toBe(messages.auth[key]);
    // Switching to the other form drops the message.
    await press(messages.auth.noAccount);
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(button(messages.auth.haveAccount)).toBeTruthy();
  });

  it('[C-WEB-06] sends one request when submitted twice in a row', async () => {
    const { fetch } = server({ '/api/auth/login': 200 });
    await show();
    await wrapper.get('#email').setValue(user.email);
    await wrapper.get('#password').setValue('long-enough');
    void wrapper.get('form').trigger('submit');
    void wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(fetch.mock.calls.filter(([url]) => url === '/api/auth/login')).toHaveLength(1);
  });

  it('does not take an unreachable API for a sign-out, and tries again', async () => {
    const { answers } = server({ '/api/auth/me': 'offline' });
    await show();
    expect(wrapper.find('#email').exists()).toBe(false);
    answers['/api/auth/me'] = 200;
    await press(messages.error.retry);
    expect(page().isVisible()).toBe(true);
  });

  it('does not claim a sign-out that failed', async () => {
    server({ '/api/auth/me': 200, '/api/auth/logout': 500 });
    await show();
    await press(messages.auth.signOut);
    expect(wrapper.get('[role="alert"]').text()).toBe(messages.auth.signOutFailed);
    expect(page().exists()).toBe(true);
  });

  it('forgets a failed sign-out once the session is over', async () => {
    const { answers } = server({ '/api/auth/me': 200, '/api/auth/logout': 500, '/api/auth/login': 200 });
    await show();
    await press(messages.auth.signOut);
    delete answers['/api/auth/me'];
    await renewSession('/items');
    await flushPromises();
    await submit();
    expect(page().exists()).toBe(true);
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  });

  it('[C-WEB-04] returns to the form when the session cannot be renewed', async () => {
    const { answers } = server({ '/api/auth/me': 200 });
    await show();
    delete answers['/api/auth/me'];
    await renewSession('/items');
    await flushPromises();
    expect(wrapper.find('#email').exists()).toBe(true);
  });
});
