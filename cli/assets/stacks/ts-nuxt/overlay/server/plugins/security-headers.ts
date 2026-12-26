// For the pages: Caddy sets the same on a VPS, and on AWS only these are there. /api goes to the API through Caddy or
// the load balancer, which add their own. Scripts are not restricted: Nuxt puts inline ones
// in the page. A hook and not a route rule, so that HSTS can depend on the request.
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('request', (event) => {
    setResponseHeaders(event, {
      'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    });
    // Only over HTTPS, as the load balancer or proxy reports it.
    if (getRequestHeader(event, 'x-forwarded-proto') === 'https') {
      setResponseHeader(event, 'Strict-Transport-Security', 'max-age=31536000');
    }
  });
});
