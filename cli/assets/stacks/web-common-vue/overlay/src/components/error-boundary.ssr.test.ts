// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createSSRApp, defineComponent, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { reportRenderError } from '../report-error';
import AppErrorBoundary from './AppErrorBoundary.vue';

vi.mock('../report-error', () => ({ reportRenderError: vi.fn() }));

describe('AppErrorBoundary rendered on the server', () => {
  it('leaves the error to the server', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const Screen = defineComponent({
      setup: () => () => {
        throw new Error('server failure');
      },
    });
    const app = createSSRApp({ render: () => h(AppErrorBoundary, null, { default: () => h(Screen) }) });
    await expect(renderToString(app)).rejects.toThrow('server failure');
    expect(reportRenderError).not.toHaveBeenCalled();
  });
});
