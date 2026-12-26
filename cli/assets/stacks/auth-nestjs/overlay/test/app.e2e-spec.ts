import '../src/env';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { setupHttp } from '../src/http';
import { PrismaService } from '../src/prisma/prisma.service';

describe('API (e2e, test database)', () => {
  let app: INestApplication;
  let cookies: string;
  // Every request of these tests but the health check is signed in; test/auth.e2e-spec.ts covers who is not.
  const get = (url: string) => request(app.getHttpServer()).get(url).set('cookie', cookies);
  const post = (url: string) => request(app.getHttpServer()).post(url).set('cookie', cookies);

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    setupHttp(app);
    configureApp(app);
    await app.init();
    await app.get(PrismaService).item.deleteMany();
    const account = { email: `items-${Date.now()}@example.test`, password: 'e2e-password-1234' };
    const registered = await request(app.getHttpServer()).post('/api/auth/register').send(account).expect(201);
    cookies = [registered.headers['set-cookie']].flat().map((value) => value!.split(';')[0]).join('; ');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /api/health', () => request(app.getHttpServer()).get('/api/health').expect(200, { status: 'ok', database: 'up' }));

  it('creates and lists an item', async () => {
    await post('/api/items').send({ title: '  first  ' }).expect(201);
    const response = await get('/api/items').expect(200);
    expect(response.body).toEqual({ items: [expect.objectContaining({ title: 'first' })], nextCursor: null });
  });

  it('[PG-02] walks every page without repeating, also while items are added', async () => {
    await app.get(PrismaService).item.deleteMany();
    for (const title of ['1', '2', '3', '4', '5']) await post('/api/items').send({ title }).expect(201);
    const titles: string[] = [];
    let cursor: string | null = null;
    do {
      const query: Record<string, string> = cursor ? { limit: '2', cursor } : { limit: '2' };
      const response = await get('/api/items').query(query).expect(200);
      const page = response.body as { items: { title: string }[]; nextCursor: string | null };
      titles.push(...page.items.map((item) => item.title));
      cursor = page.nextCursor;
      await post('/api/items').send({ title: 'late' }).expect(201);
    } while (cursor);
    expect(titles).toEqual(['5', '4', '3', '2', '1']);
  });

  it.each([{}, { title: '' }, { title: '   ' }, { title: 'x'.repeat(201) }, { title: 'ok', extra: 1 }, { title: 'a\u0000b' }])(
    'rejects %j',
    (body) => post('/api/items').send(body).expect(400),
  );
});
