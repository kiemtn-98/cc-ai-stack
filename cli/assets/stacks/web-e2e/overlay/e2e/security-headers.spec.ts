import { expect, test } from '@playwright/test';

// The development server of Vite sends none of these; the servers of a build do.
test.skip(!process.env.E2E_BASE_URL, 'set by the production servers: run against a built stack');

const HEADERS = {
  'content-security-policy': "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
};

// The pages. What /api sends depends on what stands in front of the API: Caddy and the load balancer of AWS add them.
test('[HD-01] a page sends each security header once', async ({ request }) => {
  const sent = (await request.get('/')).headersArray();
  for (const [name, value] of Object.entries(HEADERS)) {
    expect(sent.filter((header) => header.name.toLowerCase() === name).map((header) => header.value)).toEqual([value]);
  }
});

test('[HD-02] HSTS only over HTTPS', async ({ request, baseURL }) => {
  const plain = (await request.get('/')).headers();
  if (baseURL?.startsWith('http://')) expect(plain['strict-transport-security']).toBeUndefined();
  // A proxy in front says itself which protocol the browser used.
  test.skip(!!plain['via'], 'behind a proxy');
  const secure = (await request.get('/', { headers: { 'x-forwarded-proto': 'https' } })).headers();
  expect(secure['strict-transport-security']).toBe('max-age=31536000');
});

test('[HD-03] the API documentation still answers', async ({ request }) => {
  expect((await request.get('/api/docs')).status()).toBe(200);
});
