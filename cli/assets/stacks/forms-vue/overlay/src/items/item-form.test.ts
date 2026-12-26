// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import ItemForm from './ItemForm.vue';
import { itemSchema } from './schema';
import { messages } from '../i18n';

afterEach(() => {
  document.body.innerHTML = '';
});

const setup = () => {
  const wrapper = mount(ItemForm, { props: { ready: true, sending: false }, attachTo: document.body });
  const submit = async (title: string) => {
    await wrapper.get('input').setValue(title);
    await wrapper.get('form').trigger('submit');
    await flushPromises();
  };
  return { wrapper, submit };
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
    const { wrapper, submit } = setup();
    await submit(title);
    const error = wrapper.get('[role="alert"]');
    expect(error.text()).toBe(messages.form.titleRequired);
    const input = wrapper.get('input');
    expect(input.attributes('aria-invalid')).toBe('true');
    expect(input.attributes('aria-describedby')).toBe(error.attributes('id'));
    expect(document.activeElement).toBe(input.element);
    expect(wrapper.emitted('submit')).toBeUndefined();
  });

  it('explains a pasted NUL character and sends nothing', async () => {
    const { wrapper, submit } = setup();
    await submit('a\0b');
    expect(wrapper.get('[role="alert"]').text()).toBe(messages.form.titleNul);
    expect(wrapper.emitted('submit')).toBeUndefined();
  });

  it('stops typing at the limit of the API', () => {
    expect(setup().wrapper.get('input').attributes('maxlength')).toBe('200');
  });

  it('drops the error once the title is fixed, sends it trimmed and clears on request', async () => {
    const { wrapper, submit } = setup();
    await submit('');
    await submit(' milk ');
    const [title, clear] = wrapper.emitted('submit')![0] as [string, () => void];
    expect(title).toBe('milk');
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    clear();
    await flushPromises();
    expect(wrapper.get('input').element.value).toBe('');
  });
});
