// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { proxy } from './proxy';

const call = (path: string, headers: Record<string, string> = {}) =>
  proxy(new NextRequest(`http://localhost:3000${path}`, { headers }));

describe('proxy', () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each(['/api', '/api/items?limit=1&cursor=Mg'])('passes %s on to the API', (path) => {
    vi.stubEnv('API_URL', 'http://api:3001');
    expect(call(path).headers.get('x-middleware-rewrite')).toBe(`http://api:3001${path}`);
  });

  it.each(['/', '/apiary'])('leaves %s to the web app', (path) => {
    expect(call(path).headers.get('x-middleware-rewrite')).toBeNull();
  });

  it('[HD-01] sets the security headers', () => {
    const { headers } = call('/');
    expect(headers.get('content-security-policy')).toBe("frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
    expect(headers.get('x-content-type-options')).toBe('nosniff');
    expect(headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  });

  it('[HD-02] sends HSTS over HTTPS only', () => {
    expect(call('/').headers.get('strict-transport-security')).toBeNull();
    expect(call('/', { 'x-forwarded-proto': 'https' }).headers.get('strict-transport-security')).toBe('max-age=31536000');
  });
});
