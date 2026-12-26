// @vitest-environment node
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ItemsPanel } from './items-panel';

// A server-rendered page is visible before it runs in the browser.
describe('ItemsPanel rendered on the server', () => {
  it('cannot be used yet and calls no API', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const html = renderToString(<ItemsPanel />);
    // The attribute, not the "disabled:" classes of the styles.
    expect(html).toMatch(/<input[^>]* disabled=""/);
    expect(html).toMatch(/<button[^>]* disabled=""/);
    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
