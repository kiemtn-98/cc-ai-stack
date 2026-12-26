import * as Sentry from '@sentry/nextjs';
import { describe, expect, it, vi } from 'vitest';
import { reportRenderError } from './report-error';

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

describe('errors caught by an error screen', () => {
  it('are sent to Sentry once', () => {
    const error = new Error('render failed');
    reportRenderError(error);
    expect(Sentry.captureException).toHaveBeenCalledOnce();
    expect(Sentry.captureException).toHaveBeenCalledWith(error);
  });
});
