import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ItemForm } from './item-form';
import { itemSchema } from './schema';
import { messages } from '../i18n';

afterEach(cleanup);

const setup = () => {
  const onSubmit = vi.fn();
  render(<ItemForm sending={false} onSubmit={onSubmit} />);
  return { onSubmit, input: screen.getByLabelText(messages.items.newItem) as HTMLInputElement };
};

describe('itemSchema', () => {
  it('has the limits of the API', () => {
    const accepts = (title: string) => itemSchema.safeParse({ title }).success;
    expect(accepts('x'.repeat(200))).toBe(true);
    expect(accepts(` ${'x'.repeat(200)} `)).toBe(true);
    expect(accepts('x'.repeat(201))).toBe(false);
    expect(accepts('a\0b')).toBe(false);
    expect(accepts('   ')).toBe(false);
  });
});

describe('ItemForm', () => {
  it.each(['', '   '])('explains a title of %j next to the input and sends nothing', async (title) => {
    const { onSubmit, input } = setup();
    if (title) await userEvent.type(input, title);
    await userEvent.click(screen.getByRole('button', { name: messages.items.add }));
    const error = await screen.findByRole('alert');
    expect(error.textContent).toBe(messages.form.titleRequired);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(error.id);
    expect(document.activeElement).toBe(input);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('explains a pasted NUL character and sends nothing', async () => {
    const { onSubmit, input } = setup();
    await userEvent.click(input);
    await userEvent.paste('a\0b');
    await userEvent.click(screen.getByRole('button', { name: messages.items.add }));
    expect((await screen.findByRole('alert')).textContent).toBe(messages.form.titleNul);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('stops typing at the limit of the API', () => {
    expect(setup().input.maxLength).toBe(200);
  });

  it('drops the error once the title is fixed and sends it trimmed', async () => {
    const { onSubmit, input } = setup();
    await userEvent.type(input, '{Enter}');
    await screen.findByRole('alert');
    await userEvent.type(input, ' milk {Enter}');
    expect(onSubmit).toHaveBeenCalledWith('milk', expect.any(Function));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(input.getAttribute('aria-invalid')).toBe('false');
  });
});
