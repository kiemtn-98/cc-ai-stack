import { expect, test, type APIResponse } from './fixtures';

// What every API of the stack promises, whatever its language. Requests go through the web app, as a browser's do.
async function expectError(response: APIResponse, statuses: number[]) {
  expect(statuses).toContain(response.status());
  const body = await response.json();
  expect(body).toEqual({ statusCode: response.status(), message: expect.anything(), error: expect.any(String) });
  expect([body.message].flat().every((message) => typeof message === 'string' && message.length > 0)).toBe(true);
  expect(response.headers()['x-request-id']).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
}

test('[ER-01] an unknown path answers 404 in the common format', async ({ request }) => {
  await expectError(await request.get('/api/no-such-thing'), [404]);
});

// Some frameworks answer 405 to a wrong method and 415 to a wrong content type, others 404 and 400.
test('[ER-01] a wrong method answers in the common format', async ({ request }) => {
  await expectError(await request.delete('/api/items'), [404, 405]);
});

test('[ER-01] a wrong content type answers in the common format', async ({ request }) => {
  const response = await request.post('/api/items', { headers: { 'content-type': 'text/plain' }, data: 'title' });
  await expectError(response, [400, 415]);
});

test('[ER-01] invalid input answers 400 in the common format', async ({ request }) => {
  const headers = { 'content-type': 'application/json' };
  await expectError(await request.post('/api/items', { headers, data: Buffer.from('{') }), [400]);
  await expectError(await request.post('/api/items', { data: { title: '' } }), [400]);
});

test('[LG-02] a well-formed request id is kept and any other is replaced', async ({ request }) => {
  const kept = await request.get('/api/items', { headers: { 'x-request-id': 'contract-test_1' } });
  expect(kept.headers()['x-request-id']).toBe('contract-test_1');
  const replaced = await request.get('/api/items', { headers: { 'x-request-id': 'not a valid id' } });
  expect(replaced.headers()['x-request-id']).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
});

test('[PG-03] a wrong limit or cursor answers 400', async ({ request }) => {
  for (const query of ['limit=0', 'limit=-1', 'limit=101', 'limit=ten', 'cursor=nonsense']) {
    await expectError(await request.get(`/api/items?${query}`), [400]);
  }
});

test('[PG-01] a page says where the next one starts, and the last one says null', async ({ request }) => {
  for (const title of ['contract page 1', 'contract page 2']) {
    expect((await request.post('/api/items', { data: { title } })).status()).toBe(201);
  }
  const first = await (await request.get('/api/items?limit=1')).json();
  expect(first).toEqual({ items: [expect.anything()], nextCursor: expect.any(String) });
  let last = first;
  while (last.nextCursor !== null) {
    last = await (await request.get(`/api/items?limit=100&cursor=${encodeURIComponent(last.nextCursor)}`)).json();
  }
  expect(last.nextCursor).toBeNull();
});

test('[ER-03] the health check keeps its own body', async ({ request }) => {
  const response = await request.get('/api/health');
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: 'ok', database: 'up' });
});

// The documentation may answer with a redirect, and names its files relative to the address the browser ends up on.
test('[HD-04] the API documentation loads its own files', async ({ request }) => {
  const page = await request.get('/api/docs');
  expect(page.status()).toBe(200);
  const address = new URL(page.url());
  const tags = (await page.text()).matchAll(/<(?:script[^>]*?\ssrc|link[^>]*?\shref)=["']([^"']+)["']/g);
  for (const [, file] of tags) {
    const url = new URL(file, address);
    // Files of a CDN are not ours to check.
    if (url.origin === address.origin) expect((await request.get(url.href)).status(), url.href).toBe(200);
  }
});
