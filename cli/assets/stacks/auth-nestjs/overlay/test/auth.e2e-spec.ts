import '../src/env';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/auth/auth.service';
import { configureApp } from '../src/configure-app';
import { setupHttp } from '../src/http';
import { PrismaService } from '../src/prisma/prisma.service';

const password = 'e2e-password-1234';
const email = () => `auth-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`;

describe('sign-in (e2e, test database)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    setupHttp(app);
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  const post = (path: string) => request(app.getHttpServer()).post(`/api/${path}`);
  const jar = (response: request.Response) =>
    [response.headers['set-cookie']].flat().map((value) => value!.split(';')[0]).join('; ');

  it('needs a sign-in for the items and not for the health check', async () => {
    await request(app.getHttpServer()).get('/api/items').expect(401);
    await post('items').send({ title: 'anonymous' }).expect(401);
    await request(app.getHttpServer()).get('/api/health').expect(200);
  });

  it('creates one account for two requests at once, and stores only hashes', async () => {
    const account = { email: email(), password };
    const statuses = await Promise.all([1, 2].map(async () => (await post('auth/register').send(account)).status));
    expect(statuses.sort()).toEqual([201, 409]);
    const user = await app.get(PrismaService).user.findUniqueOrThrow({ where: { email: account.email }, include: { refreshTokens: true } });
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(user.refreshTokens).toEqual([expect.objectContaining({ tokenHash: expect.stringMatching(/^[0-9a-f]{64}$/), revokedAt: null })]);
  });

  it('[C-API-18] one of two refreshes at once wins, and no token stays usable', async () => {
    const account = { email: email(), password };
    const signedIn = jar(await post('auth/register').send(account).expect(201));
    const answers = await Promise.all([1, 2].map(() => post('auth/refresh').set('cookie', signedIn)));
    expect(answers.map((answer) => answer.status).sort()).toEqual([204, 401]);
    const alive = await app.get(PrismaService).refreshToken.count({ where: { user: { email: account.email }, revokedAt: null } });
    expect(alive).toBe(0);
  });

  // The session ends while a refresh of it has revoked the old token and not yet stored the new one.
  it.each(['a logout', 'a used token'])('[C-API-09] [C-API-11] %s during a refresh leaves no token usable', async (how) => {
    const account = { email: email(), password };
    const first = jar(await post('auth/register').send(account).expect(201));
    const second = jar(await post('auth/refresh').set('cookie', first).expect(204));
    const service = app.get(AuthService) as unknown as { issue: (...args: unknown[]) => Promise<unknown> };
    const issue = service.issue.bind(service);
    let reached = () => {};
    const revoked = new Promise<void>((resolve) => (reached = resolve));
    jest.spyOn(service, 'issue').mockImplementationOnce(async (...args) => {
      reached();
      await new Promise((resolve) => setTimeout(resolve, 500));
      return issue(...args);
    });
    const refresh = post('auth/refresh').set('cookie', second).then((answer) => answer);
    await revoked;
    const end = how === 'a logout' ? post('auth/logout').set('cookie', second) : post('auth/refresh').set('cookie', first);
    await Promise.all([refresh, end]);
    const alive = await app.get(PrismaService).refreshToken.count({ where: { user: { email: account.email }, revokedAt: null } });
    expect(alive).toBe(0);
  });
});
