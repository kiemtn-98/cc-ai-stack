import '../src/env';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';
import { setupHttp } from '../src/http';

const pdf = (length: number) => Buffer.from('%PDF-1.7'.padEnd(length, '.'));

describe('files (e2e, test database)', () => {
  let app: INestApplication;
  let dir: string;
  let owner: string;
  let other: string;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'files-e2e-'));
    Object.assign(process.env, { FILES_DIR: dir, FILES_MAX_BYTES: '1000', FILES_QUOTA_BYTES: '1500' });
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    setupHttp(app);
    configureApp(app);
    await app.init();
    [owner, other] = await Promise.all([account(), account()]);
  });

  afterAll(async () => {
    await app?.close();
    rmSync(dir, { recursive: true, force: true });
  });

  async function account(): Promise<string> {
    const email = `files-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`;
    const response = await request(app.getHttpServer()).post('/api/auth/register').send({ email, password: 'e2e-password-1234' }).expect(201);
    return [response.headers['set-cookie']].flat().map((value) => value!.split(';')[0]).join('; ');
  }

  const server = () => request(app.getHttpServer());
  const upload = (cookie: string, content: Buffer, name = 'a.pdf', type = 'application/octet-stream') =>
    server().post(`/api/files?name=${encodeURIComponent(name)}`).set('cookie', cookie).set('content-type', type).send(content);

  it('[ST-01] uploads, lists, downloads byte for byte and deletes', async () => {
    const { body } = await upload(owner, pdf(200), 'hóa đơn.pdf').expect(201);
    expect(body).toEqual({ id: expect.any(Number), name: 'hóa đơn.pdf', type: 'application/pdf', size: 200, createdAt: expect.any(String) });
    const list = await server().get('/api/files').set('cookie', owner).expect(200);
    expect(list.body.items[0]).toEqual(body);
    const download = await server()
      .get(`/api/files/${body.id}/content`)
      .set('cookie', owner)
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk)).on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200)
      .expect('content-type', 'application/pdf')
      .expect('x-content-type-options', 'nosniff')
      .expect('content-disposition', /^attachment; /);
    expect(download.body).toEqual(pdf(200));
    await server().delete(`/api/files/${body.id}`).set('cookie', owner).expect(204);
    await server().get(`/api/files/${body.id}/content`).set('cookie', owner).expect(404);
  });

  it('[ST-02] needs a sign-in and hides the files of others', async () => {
    await server().get('/api/files').expect(401);
    await upload('', pdf(20)).expect(401);
    const { body } = await upload(owner, pdf(20)).expect(201);
    await server().get(`/api/files/${body.id}/content`).set('cookie', other).expect(404);
    await server().delete(`/api/files/${body.id}`).set('cookie', other).expect(404);
    expect((await server().get('/api/files').set('cookie', other).expect(200)).body.items).toEqual([]);
    await server().delete(`/api/files/${body.id}`).set('cookie', owner).expect(204);
  });

  it('[ST-03] [ST-04] refuses what is too large or of another kind', async () => {
    await upload(owner, pdf(1001)).expect(413);
    await upload(owner, Buffer.from('<html></html>'), 'a.png').expect(415);
    await upload(owner, Buffer.alloc(0)).expect(400);
  });

  it('[ST-06] two uploads at once cannot pass the limit of the account together', async () => {
    const statuses = await Promise.all([1, 2].map(async () => (await upload(other, pdf(900))).status));
    expect(statuses.sort()).toEqual([201, 409]);
  });

  // The type that cannot come from a form of another site: it needs a preflight the API does not grant.
  it('[ST-07] takes raw bytes on the upload route only', async () => {
    await upload(owner, pdf(20), 'a.pdf', 'text/plain').expect(415);
    await upload(owner, pdf(20), 'a.pdf', 'multipart/form-data; boundary=x').expect(415);
    await server().post('/api/files?name=a.pdf').set('cookie', owner).expect(415);
    await server().post('/api/items').set('cookie', owner).set('content-type', 'application/octet-stream').send(pdf(20)).expect(415);
  });
});
