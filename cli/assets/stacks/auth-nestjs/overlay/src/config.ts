type Env = Record<string, string | undefined>;

// An origin is a scheme and a host, without a path. "*" is accepted and ignored by the CORS setup.
const ORIGIN = /^https?:\/\/[^/?#@\s]+\/*$/;

// Every variable the API reads is checked here, once, at start-up.
// A message names the variable and never shows its value: DATABASE_URL holds a password.
export function checkEnvironment(env: Env): void {
  const problems: string[] = [];
  if (!/^postgres(ql)?:\/\/./.test(env.DATABASE_URL ?? '')) {
    problems.push('DATABASE_URL must be set to a postgresql:// URL (see .env.example)');
  }
  const port = env.PORT || '3001';
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    problems.push('PORT must be a number from 1 to 65535');
  }
  const origins = (env.CORS_ORIGINS ?? '').split(',').map((origin) => origin.trim());
  if (!origins.every((origin) => !origin || origin === '*' || ORIGIN.test(origin))) {
    problems.push('CORS_ORIGINS must list origins such as https://example.com, separated by commas');
  }
  if (!['', 'json', 'text'].includes(env.LOG_FORMAT ?? '')) {
    problems.push('LOG_FORMAT must be "json" or "text"');
  }
  if (Buffer.byteLength(env.JWT_SECRET ?? '') < 32) {
    problems.push('JWT_SECRET must be set to at least 32 bytes (see .env.example)');
  }
  if (!['', 'open', 'closed'].includes(env.AUTH_REGISTRATION ?? '')) {
    problems.push('AUTH_REGISTRATION must be "open" or "closed"');
  }
  if (problems.length) throw new Error(problems.join('; '));
}
