import * as Sentry from '@sentry/react';
import { describe, expect, it, vi } from 'vitest';
import { reportRenderError } from './report-error';

vi.mock('@sentry/react', () => ({ captureException: vi.fn() }));

describe('errors caught by an error screen', () => {
  it('are sent to Sentry once', () => {
    const error = new Error('render failed');
    reportRenderError(error);
    expect(Sentry.captureException).toHaveBeenCalledOnce();
    expect(Sentry.captureException).toHaveBeenCalledWith(error);
  });
});
