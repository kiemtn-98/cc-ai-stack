import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { messages } from '../i18n';
import { AuthGate } from './gate';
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

const show = () =>
  render(
    <AuthGate>
      <p>the page</p>
    </AuthGate>,
  );

async function fill(button = messages.auth.signIn) {
  await userEvent.type(await screen.findByLabelText(messages.auth.email), user.email);
  await userEvent.type(screen.getByLabelText(messages.auth.password), 'long-enough');
  await userEvent.click(screen.getByRole('button', { name: button }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('AuthGate', () => {
  it('[C-WEB-01] shows the form, not the page, to someone who is not signed in', async () => {
    server({});
    show();
    expect(screen.getByRole('status').textContent).toBe(messages.common.loading);
    // Rendered already, so that a server can answer 404 for it, but not shown.
    expect(screen.getByText('the page').parentElement!.hidden).toBe(true);
    expect(await screen.findByLabelText(messages.auth.email)).toBeTruthy();
    expect(screen.queryByText('the page')).toBeNull();
  });

  it('shows the page and the account to someone who is', async () => {
    server({ '/api/auth/me': 200 });
    show();
    const page = screen.getByText('the page');
    expect(await screen.findByText(user.email)).toBeTruthy();
    expect(page.parentElement!.hidden).toBe(false);
    // Shown, not created a second time: what the page has loaded stays.
    expect(screen.getByText('the page')).toBe(page);
  });

  it('signs in and then out', async () => {
    const { fetch } = server({ '/api/auth/login': 200, '/api/auth/logout': 204 });
    show();
    await fill();
    expect(await screen.findByText('the page')).toBeTruthy();
    const [, init] = fetch.mock.calls.find(([url]) => url === '/api/auth/login')!;
    expect(JSON.parse(String(init!.body))).toEqual({ email: user.email, password: 'long-enough' });
    await userEvent.click(screen.getByRole('button', { name: messages.auth.signOut }));
    expect(await screen.findByLabelText(messages.auth.email)).toBeTruthy();
    expect(screen.queryByText('the page')).toBeNull();
  });

  it('creates an account', async () => {
    server({ '/api/auth/register': 201 });
    show();
    await userEvent.click(await screen.findByRole('button', { name: messages.auth.noAccount }));
    expect(screen.getByText(messages.auth.passwordHint)).toBeTruthy();
    await fill(messages.auth.createAccount);
    expect(await screen.findByText('the page')).toBeTruthy();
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
    show();
    await fill();
    expect((await screen.findByRole('alert')).textContent).toBe(messages.auth[key]);
    // Switching to the other form drops the message.
    await userEvent.click(screen.getByRole('button', { name: messages.auth.noAccount }));
    expect(screen.queryByRole('alert')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: messages.auth.haveAccount }));
  });

  it('[C-WEB-06] sends one request when submitted twice in a row', async () => {
    const { fetch } = server({ '/api/auth/login': 200 });
    show();
    await userEvent.type(await screen.findByLabelText(messages.auth.email), user.email);
    await userEvent.type(screen.getByLabelText(messages.auth.password), 'long-enough');
    const form = screen.getByLabelText(messages.auth.email).closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(await screen.findByText('the page')).toBeTruthy();
    expect(fetch.mock.calls.filter(([url]) => url === '/api/auth/login')).toHaveLength(1);
  });

  it('does not take an unreachable API for a sign-out, and tries again', async () => {
    const { answers } = server({ '/api/auth/me': 'offline' });
    show();
    await userEvent.click(await screen.findByRole('button', { name: messages.error.retry }));
    expect(screen.queryByLabelText(messages.auth.email)).toBeNull();
    answers['/api/auth/me'] = 200;
    await userEvent.click(await screen.findByRole('button', { name: messages.error.retry }));
    expect(await screen.findByText('the page')).toBeTruthy();
  });

  it('does not claim a sign-out that failed', async () => {
    server({ '/api/auth/me': 200, '/api/auth/logout': 500 });
    show();
    await userEvent.click(await screen.findByRole('button', { name: messages.auth.signOut }));
    expect((await screen.findByRole('alert')).textContent).toBe(messages.auth.signOutFailed);
    expect(screen.getByText('the page')).toBeTruthy();
  });

  it('forgets a failed sign-out once the session is over', async () => {
    const { answers } = server({ '/api/auth/me': 200, '/api/auth/logout': 500, '/api/auth/login': 200 });
    show();
    await userEvent.click(await screen.findByRole('button', { name: messages.auth.signOut }));
    await screen.findByRole('alert');
    delete answers['/api/auth/me'];
    await renewSession('/items');
    await fill();
    expect(await screen.findByText('the page')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('[C-WEB-04] returns to the form when the session cannot be renewed', async () => {
    const { answers } = server({ '/api/auth/me': 200 });
    show();
    await screen.findByText('the page');
    delete answers['/api/auth/me'];
    await renewSession('/items');
    expect(await screen.findByLabelText(messages.auth.email)).toBeTruthy();
  });
});
