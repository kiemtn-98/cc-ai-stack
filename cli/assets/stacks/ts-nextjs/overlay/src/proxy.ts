import { NextResponse, type NextRequest } from 'next/server';

// The browser sees one origin: /api is passed on to the API. Here and not as a rewrite of next.config.ts, because
// Next.js drops the response headers of a rewrite to another server.
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const response =
    pathname === '/api' || pathname.startsWith('/api/')
      ? NextResponse.rewrite(new URL(`${pathname}${search}`, process.env.API_URL))
      : NextResponse.next();
  // Caddy sets the same on a VPS; on AWS only these are there. Scripts are not restricted: Next.js puts inline ones
  // in the page.
  response.headers.set('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  // Only over HTTPS, as the load balancer or proxy reports it.
  if (request.headers.get('x-forwarded-proto') === 'https') {
    response.headers.set('Strict-Transport-Security', 'max-age=31536000');
  }
  return response;
}
