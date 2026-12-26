import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import { reportRenderError } from '../report-error';
import AppErrorBoundary from './AppErrorBoundary.vue';
import { messages } from '../i18n';

vi.mock('../report-error', () => ({ reportRenderError: vi.fn() }));

// What reaches the app once the boundary has seen the error.
const mountFailing = (error: Error) => {
  const passedOn = vi.fn();
  const Button = defineComponent({
    setup: () => () => h('button', { onClick: () => { throw error; } }, 'Do it'),
  });
  const wrapper = mount(AppErrorBoundary, {
    slots: { default: () => h(Button) },
    global: { config: { errorHandler: passedOn } },
  });
  return { wrapper, passedOn };
};

describe('AppErrorBoundary', () => {
  it('keeps the screen when an event handler fails', async () => {
    const error = new Error('click failed');
    const { wrapper, passedOn } = mountFailing(error);
    await wrapper.get('button').trigger('click');
    expect(wrapper.text()).toBe('Do it');
    expect(passedOn).toHaveBeenCalledWith(error, expect.anything(), expect.anything());
  });

  it('leaves a fatal error to the framework', async () => {
    const error = Object.assign(new Error('not found'), { fatal: true });
    const passedOn = vi.fn();
    const Screen = defineComponent({
      setup: () => () => {
        throw error;
      },
    });
    // What is not stopped reaches the app, and the test utils throw it again while mounting.
    const options = { slots: { default: () => h(Screen) }, global: { config: { errorHandler: passedOn } } };
    expect(() => mount(AppErrorBoundary, options)).toThrow('not found');
    expect(passedOn).toHaveBeenCalledWith(error, expect.anything(), expect.anything());
  });

  it('shows a fallback without the message of the error, reports it once and can try again', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    let broken = true;
    const Screen = defineComponent({
      setup: () => () => {
        if (broken) throw new Error('secret detail');
        return h('p', 'Working');
      },
    });

    const wrapper = mount(AppErrorBoundary, { slots: { default: () => h(Screen) } });
    await nextTick();
    expect(wrapper.text()).toContain(messages.error.title);
    expect(wrapper.text()).not.toContain('secret detail');
    expect(reportRenderError).toHaveBeenCalledTimes(1);
    // Without an error reporting tool the console is the only trace.
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ message: 'secret detail' }));

    broken = false;
    await wrapper.get('button').trigger('click');
    expect(wrapper.text()).toBe('Working');
  });
});
