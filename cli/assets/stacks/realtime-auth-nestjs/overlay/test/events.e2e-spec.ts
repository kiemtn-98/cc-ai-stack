import '../src/env';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { setupHttp } from '../src/http';
import { PrismaService } from '../src/prisma/prisma.service';

/** Reads an event stream until "expected" has arrived. */
async function reader(response: Response) {
  const body = response.body!.getReader();
  let text = '';
  return {
    /** What arrived up to and with "expected". */
    async until(expected: string): Promise<string> {
      while (!text.includes(expected)) {
        const { value, done } = await body.read();
        if (done) throw new Error(`The stream ended without ${expected}: ${text}`);
        text += new TextDecoder().decode(value);
      }
      const seen = text;
      text = '';
      return seen;
    },
    cancel: () => body.cancel(),
  };
}

describe('Events (e2e, test database)', () => {
  let apps: INestApplication[];
  let urls: string[];
  let cookies = '';

  const start = async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = module.createNestApplication();
    setupHttp(app);
    configureApp(app);
    app.enableShutdownHooks();
    await app.listen(0);
    return app;
  };
  const listen = async (url: string) => reader(await fetch(`${url}/api/events`, { headers: { cookie: cookies } }));
  const add = (url: string) =>
    fetch(`${url}/api/items`, { method: 'POST', headers: { cookie: cookies, 'content-type': 'application/json' }, body: '{"title":"live"}' });

  beforeAll(async () => {
    // Two copies of the API on one database.
    apps = [await start(), await start()];
    urls = await Promise.all(apps.map(async (app) => (await app.getUrl()).replace('[::1]', 'localhost')));
    const account = { email: `events-${Date.now()}@example.test`, password: 'e2e-password-1234' };
    const registered = await request(apps[0]!.getHttpServer()).post('/api/auth/register').send(account).expect(201);
    cookies = [registered.headers['set-cookie']].flat().map((value) => value!.split(';')[0]).join('; ');
  });

  afterAll(async () => {
    await Promise.all(apps.map((app) => app.close()));
  });

  it('[RT-18] refuses the sixth stream of an account and frees a closed one', async () => {
    const open = () => fetch(`${urls[0]}/api/events`, { headers: { cookie: cookies } });
    // Streams of the tests before may still be closing.
    await new Promise((resolve) => setTimeout(resolve, 200));
    // Asking for the headers alone takes no place.
    for (let i = 0; i < 6; i++) {
      expect((await fetch(`${urls[0]}/api/events`, { method: 'HEAD', headers: { cookie: cookies } })).status).toBe(200);
    }
    const streams = await Promise.all([open(), open(), open(), open(), open()]);
    expect((await open()).status).toBe(429);
    await streams[0]!.body!.cancel();
    await new Promise((resolve) => setTimeout(resolve, 200));
    const again = await open();
    expect(again.status).toBe(200);
    await Promise.all([...streams.slice(1), again].map((response) => response.body!.cancel()));
  });

  it('[RT-13] refuses a stream without a sign-in', async () => {
    await request(apps[0]!.getHttpServer()).get('/api/events').expect(401);
  });

  it('[RT-11] announces what one copy stored to the clients of another', async () => {
    const stream = await listen(urls[1]!);
    await stream.until(': connected');
    await add(urls[0]!);
    await stream.until('data: items');
    await stream.cancel();
  });

  it('[RT-12] announces nothing for a transaction that is undone', async () => {
    const stream = await listen(urls[0]!);
    await stream.until(': connected');
    const prisma = apps[0]!.get(PrismaService);
    await prisma
      .$transaction(async (database) => {
        await database.item.create({ data: { title: 'undone' } });
        throw new Error('undo');
      })
      .catch(() => undefined);
    // Sent after the one that was undone: it arrives first only if the other was never sent.
    await prisma.$executeRaw`SELECT pg_notify('app_events', 'marker')`;
    const before = await stream.until('data: marker');
    expect(before).not.toContain('data: items');
    await stream.cancel();
  });

  it('[RT-15] listens again after the database drops the connection', async () => {
    const stream = await listen(urls[0]!);
    await stream.until(': connected');
    await apps[0]!
      .get(PrismaService)
      .$executeRaw`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND query LIKE 'LISTEN %'`;
    await stream.until('data: *');
    await add(urls[1]!);
    await stream.until('data: items');
    await stream.cancel();
  }, 15_000);

  it('[RT-17] stops while streams are open', async () => {
    const app = await start();
    const stream = await listen((await app.getUrl()).replace('[::1]', 'localhost'));
    await stream.until(': connected');
    await app.close();
    await expect(stream.until('never')).rejects.toThrow();
  });
});
