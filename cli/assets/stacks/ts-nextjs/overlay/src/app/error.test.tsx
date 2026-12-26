import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reportRenderError } from '@/report-error';
import ErrorPage from './error';
import { messages } from '@/i18n';

vi.mock('@/report-error', () => ({ reportRenderError: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('error page', () => {
  it('hides the message of the error, reports it once and offers to try again', async () => {
    const retry = vi.fn();
    const error = new Error('secret detail');
    const view = render(<ErrorPage error={error} retry={retry} />);
    view.rerender(<ErrorPage error={error} retry={retry} />);
    expect(view.baseElement.textContent).toContain(messages.error.title);
    expect(view.baseElement.textContent).not.toContain('secret detail');
    expect(reportRenderError).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: messages.error.retry }));
    // retry fetches the data of the server again; reset would only render the old answer.
    expect(retry).toHaveBeenCalledOnce();
  });

  it('leaves an error of the server to the server', () => {
    render(<ErrorPage error={Object.assign(new Error('x'), { digest: '123' })} retry={() => {}} />);
    expect(reportRenderError).not.toHaveBeenCalled();
  });
});
