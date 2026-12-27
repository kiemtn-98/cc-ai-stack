// The Nuxt web app forwards /api to the API (cases HD-04).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const STACKS = join(import.meta.dirname, '../../assets/stacks');

describe('nuxt proxy', () => {
  it.each(['ts-nuxt', 'i18n-nuxt'])('[HD-04] %s hands the redirect of the API documentation to the browser', (pack) => {
    const config = readFileSync(join(STACKS, pack, 'overlay/nuxt.config.ts'), 'utf8');
    expect(config).toContain("'/api/docs': { proxy: { to: `${apiUrl}/api/docs`, fetchOptions: { redirect: 'manual' } } }");
    // Every other path keeps the redirects inside the proxy, where the address of the API is known.
    expect(config.match(/redirect: 'manual'/g)).toHaveLength(1);
  });
});
