// The browser tests that generated projects get.
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assetUrl, readAsset } from '../../src/assets-dir';
import { listFiles } from '../../src/scaffold/overlay';

const specs = listFiles(fileURLToPath(assetUrl('stacks')))
  .map((path) => path.replaceAll('\\', '/'))
  .filter((path) => /\/e2e\/.*\.spec\.ts$/.test(path));

/** A click that sends a request, then a navigation on the very next line, which can cancel that request. */
const racing = (text: string) =>
  text.split('\n').flatMap((line, index, lines) => (/\.(click|dblclick|press)\(/.test(line) && /page\.(reload|goto)\(/.test(lines[index + 1] ?? '') ? [index + 1] : []));

describe('the browser tests of a new project', () => {
  it('are found', () => expect(specs).toContain('auth-web/overlay/e2e/auth.spec.ts'));

  it.each(specs)('wait for what a click did before they leave the page: %s', (path) => {
    expect(racing(readAsset(`stacks/${path}`))).toEqual([]);
  });
});
