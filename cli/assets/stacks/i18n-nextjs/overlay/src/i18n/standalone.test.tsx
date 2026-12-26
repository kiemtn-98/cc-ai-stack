import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import GlobalError from '../app/global-error';
import { locales } from './config';
import { all } from './index';

// The real library here: this page brings the language with it.
vi.unmock('next-intl');

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.history.pushState({}, '', '/');
});

describe('the page that replaces the root layout', () => {
  it.each(locales)('speaks the language of the address (%s), with no provider around it', (locale) => {
    // It renders <html>, which React reports as misplaced inside the test container.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    window.history.pushState({}, '', `/${locale}/somewhere`);
    const view = render(<GlobalError error={new Error('secret detail')} retry={() => {}} />);
    expect(view.baseElement.textContent).toContain(all[locale].error.title);
    expect(view.baseElement.textContent).not.toContain('secret detail');
  });
});
