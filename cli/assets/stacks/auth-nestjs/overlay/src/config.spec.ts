import { checkEnvironment } from './config';

const valid = { DATABASE_URL: 'postgresql://app:secret-pass@localhost:5432/app', JWT_SECRET: 'x'.repeat(32) };

describe('environment', () => {
  it('[EV-02] accepts the values of .env.example', () => {
    expect(() => checkEnvironment(valid)).not.toThrow();
    expect(() => checkEnvironment({ ...valid, PORT: '', CORS_ORIGINS: '', LOG_FORMAT: '' })).not.toThrow();
    expect(() => checkEnvironment({ ...valid, PORT: '3001', CORS_ORIGINS: 'http://localhost:8081/, *, ', LOG_FORMAT: 'json' })).not.toThrow();
  });

  it.each([
    ['DATABASE_URL', ''],
    ['DATABASE_URL', 'mysql://app:secret-pass@localhost/app'],
    ['DATABASE_URL', 'secret-pass'],
    ['PORT', 'secret-pass'],
    ['PORT', '0'],
    ['PORT', '70000'],
    ['CORS_ORIGINS', 'secret-pass'],
    ['CORS_ORIGINS', 'http://localhost:8081/secret-pass'],
    ['LOG_FORMAT', 'secret-pass'],
    ['JWT_SECRET', ''],
    ['JWT_SECRET', 'secret-pass'],
    ['AUTH_REGISTRATION', 'secret-pass'],
  ])('[EV-01] stops on a wrong %s and does not print the value', (name, value) => {
    let message = '';
    try {
      checkEnvironment({ ...valid, [name]: value });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain(name);
    expect(message).not.toContain('secret-pass');
  });
});
