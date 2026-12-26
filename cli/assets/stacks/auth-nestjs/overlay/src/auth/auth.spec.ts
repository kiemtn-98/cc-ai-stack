// The routes and the guard over a database in memory; test/auth.e2e-spec.ts runs the same promises on PostgreSQL.
import { Controller, Get, INestApplication, Post, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { sign } from 'jsonwebtoken';
import request from 'supertest';
import { configureApp } from '../configure-app';
import { setupHttp } from '../http';
import { PrismaService } from '../prisma/prisma.service';
import { AuthModule } from './auth.module';
import { ATTEMPTS, LoginLimit } from './login-limit';

type Row = Record<string, unknown>;

// Just the queries the sign-in makes.
function table(unique: string) {
  const rows: Row[] = [];
  const matches = (row: Row, where: Row) =>
    Object.entries(where).every(([key, value]) =>
      value && typeof value === 'object' ? (row[key] as Date) > (value as { gt: Date }).gt : row[key] === value,
    );
  return {
    rows,
    findUnique: async ({ where }: { where: Row }) => rows.find((row) => matches(row, where)) ?? null,
    create: async ({ data }: { data: Row }) => {
      if (rows.some((row) => row[unique] === data[unique])) throw Object.assign(new Error('unique'), { code: 'P2002' });
      const row = { id: rows.length + 1, revokedAt: null, ...data };
      rows.push(row);
      return row;
    },
    updateMany: async ({ where, data }: { where: Row; data: Row }) => {
      const found = rows.filter((row) => matches(row, where));
      found.forEach((row) => Object.assign(row, data));
      return { count: found.length };
    },
  };
}

@Controller('private')
class PrivateController {
  @Get()
  read() {
    return { ok: true };
  }

  @Post()
  write() {
    return { ok: true };
  }
}

const SECRET = 'x'.repeat(32);
const account = { email: 'a@example.test', password: 'long-enough' };

describe('sign-in', () => {
  const saved = { ...process.env };
  let app: INestApplication;
  let users: ReturnType<typeof table>;
  let tokens: ReturnType<typeof table>;

  beforeEach(async () => {
    process.env.JWT_SECRET = SECRET;
    delete process.env.AUTH_REGISTRATION;
    users = table('email');
    tokens = table('tokenHash');
    const prisma = { user: users, refreshToken: tokens, $transaction: (work: (database: unknown) => unknown) => work({ refreshToken: tokens, $queryRaw: async () => [] }) };
    const module = await Test.createTestingModule({ imports: [AuthModule], controllers: [PrivateController] })
      .useMocker((token) => (token === PrismaService ? prisma : undefined))
      .compile();
    app = module.createNestApplication({ logger: false });
    setupHttp(app);
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    process.env = { ...saved };
  });

  const post = (path: string) => request(app.getHttpServer()).post(`/api/${path}`);
  const get = (path: string) => request(app.getHttpServer()).get(`/api/${path}`);
  const cookies = (response: request.Response) => [response.headers['set-cookie']].flat().filter(Boolean) as string[];
  const jar = (response: request.Response) => cookies(response).map((value) => value.split(';')[0]).join('; ');
  const register = async () => jar(await post('auth/register').send(account).expect(201));

  it('[C-API-01] creates an account and sets the two cookies', async () => {
    const response = await post('auth/register').send(account).expect(201);
    expect(response.body).toEqual({ id: 1, email: account.email });
    const [access, refresh] = cookies(response);
    expect(access).toMatch(/^access_token=.+; Max-Age=900; Path=\/api; .*HttpOnly; SameSite=Lax$/);
    expect(refresh).toMatch(/^refresh_token=.+; Path=\/api\/auth; .*HttpOnly; SameSite=Strict$/);
  });

  it('[C-API-20] marks the cookies "Secure" only over HTTPS', async () => {
    const plain = await post('auth/register').send(account).expect(201);
    expect(cookies(plain).join()).not.toContain('Secure');
    const secure = await post('auth/login').set('x-forwarded-proto', 'https').send(account).expect(200);
    for (const value of cookies(secure)) expect(value).toContain('Secure');
  });

  it('[C-API-02] one account per address, however it is typed', async () => {
    await register();
    await post('auth/register').send({ ...account, email: '  A@Example.TEST ' }).expect(409);
  });

  it('answers 500 when the database fails to create the account', async () => {
    users.create = async () => {
      throw new Error('down');
    };
    await post('auth/register').send(account).expect(500);
  });

  it.each([
    { email: 'nonsense', password: 'long-enough' },
    { email: account.email, password: 'short' },
    { email: account.email, password: 'x'.repeat(129) },
    { email: account.email },
    { ...account, admin: true },
  ])('[C-API-03] refuses %j', async (body) => {
    await post('auth/register').send(body).expect(400);
    expect(users.rows).toHaveLength(0);
  });

  it('[C-API-03] takes JSON only', async () => {
    await post('auth/register').type('form').send(account).expect(415);
    await post('private').type('form').send({}).expect(415);
    expect(users.rows).toHaveLength(0);
  });

  it('[C-API-05] does not say which accounts exist', async () => {
    await register();
    const wrong = await post('auth/login').send({ ...account, password: 'not-this-one' }).expect(401);
    const unknown = await post('auth/login').send({ ...account, email: 'b@example.test' }).expect(401);
    expect(unknown.body).toEqual(wrong.body);
    expect(wrong.body).toEqual({ statusCode: 401, message: 'Invalid email or password', error: 'Unauthorized' });
  });

  it('[C-API-06] [C-API-07] lets only a valid access token through', async () => {
    const signedIn = await register();
    await get('private').set('cookie', signedIn).expect(200);
    await get('auth/me').set('cookie', signedIn).expect(200, { id: 1, email: account.email });
    const options = { algorithm: 'HS256', issuer: '__PROJECT_NAME__', subject: '1' } as const;
    const unsigned = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from('{"sub":"1","iss":"__PROJECT_NAME__","exp":9999999999}').toString('base64url')}.`;
    const bad = [
      '',
      'nonsense',
      unsigned,
      sign({}, 'y'.repeat(32), { ...options, expiresIn: 60 }),
      sign({}, SECRET, { ...options, expiresIn: -1 }),
      sign({}, SECRET, options),
      sign({}, SECRET, { ...options, issuer: 'other', expiresIn: 60 }),
      sign({}, SECRET, { ...options, subject: '999', expiresIn: 60 }),
      sign({}, SECRET, { ...options, subject: 'x', expiresIn: 60 }),
    ];
    for (const token of bad) {
      await get('private').set('cookie', `access_token=${token}`).expect(401);
    }
  });

  it('[C-API-08] [C-API-09] a refresh token works once; a second use ends the session', async () => {
    const first = await register();
    const renewed = await post('auth/refresh').set('cookie', first).expect(204);
    const second = jar(renewed);
    expect(second).not.toBe(first);
    await post('auth/refresh').set('cookie', first).expect(401);
    await post('auth/refresh').set('cookie', second).expect(401);
  });

  it('[C-API-10] refuses an expired or unknown refresh token', async () => {
    const signedIn = await register();
    tokens.rows[0]!.expiresAt = new Date(0);
    await post('auth/refresh').set('cookie', signedIn).expect(401);
    await post('auth/refresh').set('cookie', 'refresh_token=unknown').expect(401);
    await post('auth/refresh').expect(401);
  });

  it('[C-API-11] ends the session on logout, also without one', async () => {
    const signedIn = await register();
    const response = await post('auth/logout').set('cookie', signedIn).expect(204);
    expect(cookies(response).join()).toContain('Expires=Thu, 01 Jan 1970');
    await post('auth/refresh').set('cookie', signedIn).expect(401);
    await post('auth/logout').expect(204);
    await post('auth/logout').set('cookie', 'refresh_token=unknown').expect(204);
  });

  it('[C-API-12] [C-API-19] limits the attempts of one address on one email', async () => {
    await register();
    const guess = (address: string, email = account.email) =>
      post('auth/login').set('x-forwarded-for', address).send({ email, password: 'not-this-one' });
    // What the caller puts in front of the address of the proxy changes nothing.
    for (let i = 0; i < ATTEMPTS; i++) await guess(`10.0.0.${i}, 192.0.2.1`).expect(401);
    const refused = await guess('192.0.2.1').expect(429);
    expect(refused.body).toEqual({ statusCode: 429, message: expect.any(String), error: 'Too Many Requests' });
    await guess('192.0.2.2').expect(401);
    await guess('192.0.2.1', 'b@example.test').expect(401);
  });

  it('[C-API-14] [C-API-21] gives an app its tokens in the body and no cookie', async () => {
    const app_ = (path: string) => post(path).set('x-auth-mode', 'token');
    const registered = await app_('auth/register').send(account).expect(201);
    expect(cookies(registered)).toEqual([]);
    const { accessToken, refreshToken } = registered.body as { accessToken: string; refreshToken: string };
    await get('private').set('authorization', `Bearer ${accessToken}`).expect(200);
    const renewed = await app_('auth/refresh').send({ refreshToken }).expect(200);
    expect(renewed.body).toEqual({ accessToken: expect.any(String), refreshToken: expect.any(String) });
    expect(cookies(renewed)).toEqual([]);
    const latest = { refreshToken: (renewed.body as { refreshToken: string }).refreshToken };
    await app_('auth/logout').send(latest).expect(204);
    await app_('auth/refresh').send(latest).expect(401);
  });

  // A script on the page could ask for tokens in the body; it must not get them for the cookie of the browser.
  it('[C-API-21] never turns the cookie into tokens in the body', async () => {
    const signedIn = await register();
    await post('auth/refresh').set('x-auth-mode', 'token').set('cookie', signedIn).expect(401);
  });

  it('[C-API-17] can refuse new accounts', async () => {
    process.env.AUTH_REGISTRATION = 'closed';
    await post('auth/register').send(account).expect(403);
    expect(users.rows).toHaveLength(0);
  });

  it('[C-API-16] stores neither the password nor the token', async () => {
    const signedIn = await register();
    expect(users.rows[0]!.passwordHash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(users.rows) + JSON.stringify(tokens.rows)).not.toContain(account.password);
    expect(signedIn).not.toContain(tokens.rows[0]!.tokenHash as string);
  });

  it('[C-API-16] [C-API-22] answers errors in one shape, and logs no email, password or token', async () => {
    const logged: unknown[] = [];
    for (const level of ['log', 'warn', 'error', 'debug', 'verbose'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => void logged.push(...args));
    }
    const first = await register();
    const conflict = await post('auth/register').send(account).expect(409);
    await post('auth/login').send({ ...account, password: 'not-this-one' }).expect(401);
    for (let i = 1; i < ATTEMPTS; i++) await post('auth/login').send({ ...account, password: 'not-this-one' });
    const limited = await post('auth/login').send(account).expect(429);
    await post('auth/refresh').set('cookie', first).expect(204);
    const reused = await post('auth/refresh').set('cookie', first).expect(401);
    process.env.AUTH_REGISTRATION = 'closed';
    const closed = await post('auth/register').send(account).expect(403);
    for (const response of [conflict, limited, reused, closed]) {
      expect(response.body).toEqual({ statusCode: response.status, message: expect.any(String), error: expect.any(String) });
      expect(response.headers['x-request-id']).toBeTruthy();
    }
    // Something is logged, and nothing of the account or its tokens.
    const text = JSON.stringify(logged);
    expect(text).toContain('Sign-in refused');
    const secrets = [account.email, account.password, 'not-this-one', ...first.split('; ').map((value) => value.split('=')[1]!)];
    for (const secret of secrets) expect(text).not.toContain(secret);
    jest.restoreAllMocks();
  });

  it('[C-API-15] does not start without a secret', async () => {
    process.env.JWT_SECRET = 'short';
    const module = Test.createTestingModule({ imports: [AuthModule] }).useMocker((token) => (token === PrismaService ? {} : undefined));
    await expect(module.compile()).rejects.toThrow('JWT_SECRET');
  });
});

describe('the count of attempts', () => {
  it('starts again after its window', () => {
    const limit = new LoginLimit();
    for (let i = 0; i < ATTEMPTS; i++) limit.attempt('a', 0);
    expect(() => limit.attempt('a', 1)).toThrow();
    expect(() => limit.attempt('a', 15 * 60 * 1000)).not.toThrow();
  });

  it('does not grow without end', () => {
    const limit = new LoginLimit();
    for (let i = 0; i < 10_050; i++) limit.attempt(`key ${i}`, i < 100 ? 0 : 20 * 60 * 1000);
    limit.attempt('last', 20 * 60 * 1000);
    expect((limit as unknown as { entries: Map<string, unknown> }).entries.size).toBeLessThanOrEqual(10_000);
  });
});
