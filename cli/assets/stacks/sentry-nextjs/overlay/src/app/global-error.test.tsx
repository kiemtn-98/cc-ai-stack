import * as Sentry from '@sentry/nextjs';
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import GlobalError from './global-error';
import { messages } from '../i18n';

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

describe('error reporting for render errors', () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  // The component renders <html>, which React reports as misplaced inside the test container; that is only noise here.
  const mount = (error: Error) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    return render(<GlobalError error={error} retry={() => {}} />);
  };

  it('[C-SEN-02] reports the render error once and shows a fallback', () => {
    const error = new Error('render failed');
    const view = mount(error);
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    expect(Sentry.captureException).toHaveBeenCalledWith(error);
    expect(view.baseElement.textContent).toContain(messages.error.title);
    // The fallback must not show the message of the error to the visitor.
    expect(view.baseElement.textContent).not.toContain('render failed');
  });

  it('leaves an error of the server to the server', () => {
    mount(Object.assign(new Error('render failed'), { digest: '123' }));
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('[C-SEN-02] reports a new error when the error changes, not on a plain re-render', () => {
    const first = new Error('first');
    const view = mount(first);
    view.rerender(<GlobalError error={first} retry={() => {}} />);
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    const second = new Error('second');
    view.rerender(<GlobalError error={second} retry={() => {}} />);
    expect(Sentry.captureException).toHaveBeenCalledTimes(2);
    expect(Sentry.captureException).toHaveBeenLastCalledWith(second);
  });
});
