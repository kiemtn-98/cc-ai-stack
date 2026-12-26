import { expect, test } from '@playwright/test';

// The development server of Vite sends none of these; the servers of a build do.
test.skip(!process.env.E2E_BASE_URL, 'set by the production servers: run against a built stack');

const HEADERS = {
  'content-security-policy': "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
};

for (const path of ['/', '/api/health']) {
  test(`[HD-01] ${path} sends each security header once`, async ({ request }) => {
    const sent = (await request.get(path)).headersArray();
    for (const [name, value] of Object.entries(HEADERS)) {
      expect(sent.filter((header) => header.name.toLowerCase() === name).map((header) => header.value)).toEqual([value]);
    }
  });
}

test('[HD-02] no HSTS over plain HTTP', async ({ request, baseURL }) => {
  test.skip(!baseURL?.startsWith('http://'), 'HTTPS sends it');
  expect((await request.get('/')).headers()['strict-transport-security']).toBeUndefined();
});
