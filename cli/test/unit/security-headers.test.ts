import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const stack = (path: string) => readFileSync(new URL(`../../assets/stacks/${path}`, import.meta.url), 'utf8');

const HEADERS = {
  'Strict-Transport-Security': 'max-age=31536000',
  'Content-Security-Policy': "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

// Caddy stands in front on a VPS; on AWS the web server of the app is the first one.
const SERVERS = [
  'deploy-vps-compose/overlay/Caddyfile',
  'ts-react-vite/overlay/nginx.conf',
  'ts-vue-vite/overlay/nginx.conf',
  'ts-nextjs/overlay/next.config.ts',
  'ts-nuxt/overlay/server/plugins/security-headers.ts',
];

describe('security headers', () => {
  it.each(SERVERS)('[HD-01] %s sets every header with the same value', (path) => {
    const text = stack(path);
    for (const [name, value] of Object.entries(HEADERS)) {
      expect(text, name).toContain(name);
      expect(text, name).toContain(value);
    }
    // Both could break a subdomain that still serves plain HTTP.
    expect(text).not.toMatch(/includeSubDomains|preload/);
  });

  // On AWS /api goes from the load balancer to the API, so no web server can add the headers there.
  it('[HD-01] the load balancer of AWS sets the headers it can on both listeners', () => {
    const alb = stack('infra-aws-terraform/overlay/infra/terraform/modules/app/alb.tf');
    const listener = (name: string) => alb.split(`resource "aws_lb_listener" "${name}" {`)[1]!.split('\n}\n')[0]!;
    for (const name of ['http', 'https']) {
      expect(listener(name)).toMatch(new RegExp(`content_security_policy_header_value += "${HEADERS['Content-Security-Policy']}"`));
      expect(listener(name)).toMatch(/x_content_type_options_header_value += "nosniff"/);
    }
    expect(listener('https')).toMatch(/strict_transport_security_header_value += "max-age=31536000"/);
    expect(listener('http')).not.toContain('strict_transport_security');
  });

  it('[HD-02] HSTS is only sent over HTTPS', () => {
    expect(stack(SERVERS[0]!)).toMatch(/@https protocol https\n[\s\S]*header @https >Strict-Transport-Security/);
    expect(stack(SERVERS[1]!)).toContain('map $http_x_forwarded_proto $hsts');
    expect(stack(SERVERS[3]!)).toContain("key: 'x-forwarded-proto', value: 'https'");
    expect(stack(SERVERS[4]!)).toContain("getRequestHeader(event, 'x-forwarded-proto') === 'https'");
  });
});
