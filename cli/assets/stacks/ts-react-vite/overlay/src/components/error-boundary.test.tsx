import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reportRenderError } from '../report-error';
import { ErrorBoundary } from './error-boundary';
import { messages } from '../i18n';

vi.mock('../report-error', () => ({ reportRenderError: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ErrorBoundary', () => {
  it('shows a fallback without the message of the error, reports it once and can try again', async () => {
    // React prints the error it caught; that is only noise here.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let broken = true;
    const Screen = () => {
      if (broken) throw new Error('secret detail');
      return <p>Working</p>;
    };

    const view = render(
      <ErrorBoundary>
        <Screen />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert').textContent).toContain(messages.error.title);
    expect(view.baseElement.textContent).not.toContain('secret detail');
    expect(reportRenderError).toHaveBeenCalledTimes(1);

    broken = false;
    await userEvent.click(screen.getByRole('button', { name: messages.error.retry }));
    expect(screen.getByText('Working')).toBeTruthy();
  });
});
