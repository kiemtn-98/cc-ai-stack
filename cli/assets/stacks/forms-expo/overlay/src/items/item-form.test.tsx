import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { messages } from '../i18n';
import { ItemForm } from './item-form';
import { ItemsScreen } from './items-screen';

const type = (text: string) => fireEvent.changeText(screen.getByLabelText(messages.items.newItem), text);
const press = () => fireEvent.press(screen.getByRole('button', { name: messages.items.add }));
const value = () => screen.getByLabelText(messages.items.newItem).props.value as string;

const show = async () => {
  const onSubmit = jest.fn<void, [string, () => void]>();
  await render(<ItemForm sending={false} onSubmit={onSubmit} />);
  return onSubmit;
};

describe('ItemForm', () => {
  it.each(['', '   '])('[MFM-01] asks for a title instead of sending "%s"', async (text) => {
    const onSubmit = await show();
    await type(text);
    await press();
    expect(await screen.findByRole('alert')).toHaveTextContent(messages.form.titleRequired);
    expect(screen.getByLabelText(messages.items.newItem).props.accessibilityHint).toBe(messages.form.titleRequired);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('[MFM-02] sends 200 characters', async () => {
    const onSubmit = await show();
    // The device cuts a longer text; the schema below is what holds if it does not.
    expect(screen.getByLabelText(messages.items.newItem).props.maxLength).toBe(200);
    await type('a'.repeat(200));
    await press();
    expect(onSubmit).toHaveBeenCalledWith('a'.repeat(200), expect.any(Function));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['201 characters', 'a'.repeat(201), 'titleTooLong'],
    ['a NUL character', 'a\0b', 'titleNul'],
  ] as const)('[MFM-02] the schema refuses %s', async (_, text, message) => {
    const onSubmit = await show();
    await type(text);
    await press();
    expect(await screen.findByRole('alert')).toHaveTextContent(messages.form[message]);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('trims the title, drops the error once it is right and empties the field on "clear"', async () => {
    const onSubmit = await show();
    await press();
    await screen.findByRole('alert');
    await type('  milk  ');
    expect(screen.queryByRole('alert')).toBeNull();
    await press();
    expect(onSubmit.mock.calls[0]![0]).toBe('milk');
    expect(value()).toBe('  milk  ');
    await act(async () => onSubmit.mock.calls[0]![1]());
    expect(value()).toBe('');
  });
});

describe('the form on the screen', () => {
  const realFetch = globalThis.fetch;
  afterAll(() => {
    globalThis.fetch = realFetch;
  });

  it('[MFM-03] keeps what was typed when the server fails, and sends one request for a double press', async () => {
    const fetch = jest.fn(async (_: string, init?: RequestInit) => {
      const body = init?.method === 'POST' ? {} : { items: [], nextCursor: null };
      return { status: init?.method === 'POST' ? 500 : 200, ok: init?.method !== 'POST', text: async () => JSON.stringify(body) };
    });
    globalThis.fetch = fetch as unknown as typeof globalThis.fetch;
    await render(<ItemsScreen />);
    await screen.findByText(messages.items.empty);
    await type('keep me');
    const button = screen.getByRole('button', { name: messages.items.add });
    await act(async () => {
      button.props.onClick?.({ persist() {}, stopPropagation() {} });
      button.props.onClick?.({ persist() {}, stopPropagation() {} });
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(messages.items.addFailed);
    expect(value()).toBe('keep me');
    expect(fetch.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
  });
});
