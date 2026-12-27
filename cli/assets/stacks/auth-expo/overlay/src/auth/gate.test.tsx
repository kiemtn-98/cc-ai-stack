import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useContext } from 'react';
import { Text } from 'react-native';
import { BarBelow } from '../components/ui/screen';
import { messages } from '../i18n';
import { AuthGate } from './gate';
import { authFetch } from './session';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => void mockStore.set(key, value)),
  deleteItemAsync: jest.fn(async (key: string) => void mockStore.delete(key)),
}));

type Answer = number | 'offline';
const user = { id: 1, email: 'a@example.test' };
const tokens = { accessToken: 'access', refreshToken: 'refresh' };

// The answers of the API, by path; what is not listed answers 401.
function server(answers: Record<string, Answer>) {
  const fetch = jest.fn(async (url: string, init?: RequestInit) => {
    void init;
    const status = answers[url.split('/api/auth/')[1]!] ?? 401;
    if (status === 'offline') throw new TypeError('offline');
    return { status, ok: status < 300, json: async () => ({ ...user, ...tokens }) };
  });
  globalThis.fetch = fetch as unknown as typeof globalThis.fetch;
  return { answers, fetch };
}

const calls = (fetch: ReturnType<typeof server>['fetch'], path: string) => fetch.mock.calls.filter(([url]) => url.endsWith(`/api/auth/${path}`));
const show = () =>
  render(
    <AuthGate>
      <Text>the app</Text>
    </AuthGate>,
  );
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const fill = async () => {
  await fireEvent.changeText(await screen.findByLabelText(messages.auth.email), ` ${user.email} `);
  await fireEvent.changeText(screen.getByLabelText(messages.auth.password), 'long-enough');
};

const realFetch = globalThis.fetch;
beforeEach(() => mockStore.clear());
afterAll(() => {
  globalThis.fetch = realFetch;
});

describe('AuthGate', () => {
  it('[C-MOB-01] shows the form, not the app, without a session, and asks the API nothing', async () => {
    const { fetch } = server({});
    await show();
    expect(await screen.findByLabelText(messages.auth.email)).toBeTruthy();
    expect(screen.queryByText('the app')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('[C-MOB-01] signs in, keeps the tokens in the secure store and signs out', async () => {
    const { fetch } = server({ login: 200, logout: 204 });
    await show();
    await fill();
    await press(messages.auth.signIn);
    expect(await screen.findByText('the app')).toBeTruthy();
    expect(screen.getByText(user.email)).toBeTruthy();
    const [, init] = calls(fetch, 'login')[0]!;
    expect(init!.headers).toMatchObject({ 'x-auth-mode': 'token' });
    expect(JSON.parse(String(init!.body))).toEqual({ email: user.email, password: 'long-enough' });
    expect(JSON.parse(mockStore.get('session')!)).toEqual(tokens);

    await press(messages.auth.signOut);
    expect(await screen.findByLabelText(messages.auth.email)).toBeTruthy();
    expect(screen.queryByText('the app')).toBeNull();
    expect(JSON.parse(String(calls(fetch, 'logout')[0]![1]!.body))).toEqual({ refreshToken: 'refresh' });
    expect(mockStore.size).toBe(0);
  });

  it('creates an account', async () => {
    const { fetch } = server({ register: 201 });
    await show();
    await screen.findByLabelText(messages.auth.email);
    await press(messages.auth.noAccount);
    expect(screen.getByText(messages.auth.passwordHint)).toBeTruthy();
    await fill();
    await press(messages.auth.createAccount);
    expect(await screen.findByText('the app')).toBeTruthy();
    expect(calls(fetch, 'register')).toHaveLength(1);
  });

  it.each([
    [400, 'invalidInput'],
    [401, 'invalid'],
    [403, 'closed'],
    [409, 'taken'],
    [429, 'tooMany'],
    [500, 'failed'],
    ['offline', 'failed'],
  ] as const)('explains a refusal with %s', async (status, key) => {
    server({ login: status });
    await show();
    await fill();
    await press(messages.auth.signIn);
    expect(await screen.findByRole('alert')).toHaveTextContent(messages.auth[key]);
    await press(messages.auth.noAccount);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: messages.auth.haveAccount })).toBeTruthy();
  });

  it.each([
    ['nothing', '', '', [messages.auth.emailRequired, messages.auth.passwordRequired]],
    ['an address without "@"', 'me', 'long-enough', [messages.auth.emailInvalid]],
  ])('shows next to the fields what is wrong with %s, and asks the API nothing', async (_, email, password, expected) => {
    const { fetch } = server({});
    await show();
    await fireEvent.changeText(await screen.findByLabelText(messages.auth.email), email);
    await fireEvent.changeText(screen.getByLabelText(messages.auth.password), password);
    await press(messages.auth.signIn);
    expect(screen.getAllByRole('alert')).toHaveLength(expected.length);
    for (const text of expected) expect(screen.getByText(text)).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('asks a new password to be long enough, and forgets the errors when the field or the form changes', async () => {
    const { fetch } = server({});
    await show();
    await screen.findByLabelText(messages.auth.email);
    await press(messages.auth.noAccount);
    await fireEvent.changeText(screen.getByLabelText(messages.auth.email), user.email);
    await fireEvent.changeText(screen.getByLabelText(messages.auth.password), 'short');
    await press(messages.auth.createAccount);
    expect(screen.getByRole('alert')).toHaveTextContent(messages.auth.passwordHint);
    await fireEvent.changeText(screen.getByLabelText(messages.auth.password), 'shorter');
    expect(screen.queryByRole('alert')).toBeNull();
    await press(messages.auth.createAccount);
    await press(messages.auth.haveAccount);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('drops the answer of the API once a field is wrong', async () => {
    server({ login: 401 });
    await show();
    await fill();
    await press(messages.auth.signIn);
    await screen.findByText(messages.auth.invalid);
    await fireEvent.changeText(screen.getByLabelText(messages.auth.password), '');
    await press(messages.auth.signIn);
    expect(screen.getByText(messages.auth.passwordRequired)).toBeTruthy();
    expect(screen.queryByText(messages.auth.invalid)).toBeNull();
  });

  it('sends nothing for an empty form, and one request when pressed twice', async () => {
    const { fetch } = server({ login: 200 });
    await show();
    await screen.findByLabelText(messages.auth.email);
    await press(messages.auth.signIn);
    expect(fetch).not.toHaveBeenCalled();
    await fill();
    const button = screen.getByRole('button', { name: messages.auth.signIn });
    await act(async () => {
      button.props.onClick?.({ persist() {}, stopPropagation() {} });
      button.props.onClick?.({ persist() {}, stopPropagation() {} });
    });
    expect(await screen.findByText('the app')).toBeTruthy();
    expect(calls(fetch, 'login')).toHaveLength(1);
  });

  // Both the screen and the bar would otherwise keep clear of the home indicator.
  it('tells the screens of the app that a bar is below them', async () => {
    mockStore.set('session', JSON.stringify(tokens));
    server({ me: 200 });
    const Probe = () => <Text>{useContext(BarBelow) ? 'bar below' : 'no bar'}</Text>;
    await render(
      <AuthGate>
        <Probe />
      </AuthGate>,
    );
    expect(await screen.findByText('bar below')).toBeTruthy();
  });

  it('[MUI-12] keeps what was typed when the sign-in is refused', async () => {
    server({ login: 401 });
    await show();
    await fill();
    await press(messages.auth.signIn);
    await screen.findByRole('alert');
    expect(screen.getByLabelText(messages.auth.email).props.value).toBe(` ${user.email} `);
    expect(screen.getByLabelText(messages.auth.password).props.value).toBe('long-enough');
  });

  it('stays signed in on the next start, and does not take an unreachable API for a sign-out', async () => {
    mockStore.set('session', JSON.stringify(tokens));
    const { answers } = server({ me: 'offline' });
    await show();
    expect(await screen.findByRole('alert')).toHaveTextContent(messages.auth.unreachable);
    expect(screen.queryByLabelText(messages.auth.email)).toBeNull();
    answers.me = 200;
    await press(messages.auth.retry);
    expect(await screen.findByText('the app')).toBeTruthy();
  });

  it('does not claim a sign-out that failed', async () => {
    mockStore.set('session', JSON.stringify(tokens));
    server({ me: 200, logout: 500 });
    await show();
    await screen.findByText('the app');
    await press(messages.auth.signOut);
    expect(await screen.findByRole('alert')).toHaveTextContent(messages.auth.signOutFailed);
    expect(screen.getByText('the app')).toBeTruthy();
    expect(mockStore.size).toBe(1);
  });

  it('forgets a failed sign-out once the session is over', async () => {
    mockStore.set('session', JSON.stringify(tokens));
    const { answers } = server({ me: 200, logout: 500, login: 200 });
    await show();
    await screen.findByText('the app');
    await press(messages.auth.signOut);
    await screen.findByRole('alert');
    delete answers.me;
    await act(async () => void (await authFetch('http://localhost:3001/api/items')));
    await fill();
    await press(messages.auth.signIn);
    expect(await screen.findByText('the app')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('returns to the form when the session cannot be renewed', async () => {
    mockStore.set('session', JSON.stringify(tokens));
    const { answers } = server({ me: 200 });
    await show();
    await screen.findByText('the app');
    delete answers.me;
    await act(async () => void (await authFetch('http://localhost:3001/api/items')));
    expect(await screen.findByLabelText(messages.auth.email)).toBeTruthy();
  });
});
