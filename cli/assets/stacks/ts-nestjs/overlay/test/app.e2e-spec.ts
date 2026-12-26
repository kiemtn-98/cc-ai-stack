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

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    setupHttp(app);
    configureApp(app);
    await app.init();
    await app.get(PrismaService).item.deleteMany();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /api/health', () => request(app.getHttpServer()).get('/api/health').expect(200, { status: 'ok', database: 'up' }));

  it('creates and lists an item', async () => {
    await request(app.getHttpServer()).post('/api/items').send({ title: '  first  ' }).expect(201);
    const response = await request(app.getHttpServer()).get('/api/items').expect(200);
    expect(response.body).toEqual({ items: [expect.objectContaining({ title: 'first' })], nextCursor: null });
  });

  it('[PG-02] walks every page without repeating, also while items are added', async () => {
    const server = app.getHttpServer();
    await app.get(PrismaService).item.deleteMany();
    for (const title of ['1', '2', '3', '4', '5']) await request(server).post('/api/items').send({ title }).expect(201);
    const titles: string[] = [];
    let cursor: string | null = null;
    do {
      const query: Record<string, string> = cursor ? { limit: '2', cursor } : { limit: '2' };
      const response = await request(server).get('/api/items').query(query).expect(200);
      const page = response.body as { items: { title: string }[]; nextCursor: string | null };
      titles.push(...page.items.map((item) => item.title));
      cursor = page.nextCursor;
      await request(server).post('/api/items').send({ title: 'late' }).expect(201);
    } while (cursor);
    expect(titles).toEqual(['5', '4', '3', '2', '1']);
  });

  it.each([{}, { title: '' }, { title: '   ' }, { title: 'x'.repeat(201) }, { title: 'ok', extra: 1 }, { title: 'a\u0000b' }])(
    'rejects %j',
    (body) => request(app.getHttpServer()).post('/api/items').send(body).expect(400),
  );
});
