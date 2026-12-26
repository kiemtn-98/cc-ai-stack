import { ArgumentsHost, Body, Catch, ConflictException, Controller, ExceptionFilter, Get, INestApplication, InternalServerErrorException, Logger, Post, Query, ServiceUnavailableException } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../configure-app';
import { setupHttp } from '../http';
import { AppLogger } from '../logging/app-logger';
import { reportError } from './report-error';

jest.mock('./report-error', () => ({ reportError: jest.fn() }));

@Controller('probe')
class ProbeController {
  @Get()
  async ok() {
    // Long enough for another request to start in between.
    await new Promise((resolve) => setTimeout(resolve, 20));
    new Logger('Probe').log('working');
    return 'ok';
  }

  @Post()
  echo(@Body() body: unknown) {
    new Logger('Probe').log('parsed');
    return body;
  }

  @Get('boom')
  boom(): never {
    throw new Error('relation "item" does not exist');
  }

  @Get('server-error')
  serverError(): never {
    throw new InternalServerErrorException('the password is wrong');
  }

  @Get('conflict')
  conflict(): never {
    throw new ConflictException('already there');
  }

  @Get('down')
  down(): never {
    throw new ServiceUnavailableException({ status: 'error', database: 'down' });
  }
}

@Controller('health')
class HealthProbe {
  @Get()
  check(@Query('down') down?: string) {
    if (down) throw new ServiceUnavailableException({ status: 'error', database: 'down' });
    return { status: 'ok' };
  }
}

// A catch-all of a module, as the error reporting module has: the API's filter has to win over it.
@Catch()
class ModuleFilter implements ExceptionFilter {
  catch(_exception: unknown, host: ArgumentsHost): void {
    host.switchToHttp().getResponse().status(599).send();
  }
}

type Line = Record<string, unknown>;

describe('errors and logs', () => {
  let app: INestApplication;
  let output = '';
  const spies: jest.SpyInstance[] = [];

  const lines = (): Line[] =>
    output
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Line);
  const server = () => request(app.getHttpServer());

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ProbeController, HealthProbe],
      providers: [{ provide: APP_FILTER, useClass: ModuleFilter }],
    }).compile();
    app = module.createNestApplication();
    app.useLogger(new AppLogger(true));
    setupHttp(app);
    configureApp(app);
    await app.init();
  });

  beforeEach(() => {
    output = '';
    for (const stream of [process.stdout, process.stderr]) {
      spies.push(
        jest.spyOn(stream, 'write').mockImplementation((chunk) => {
          output += String(chunk);
          return true;
        }),
      );
    }
  });

  afterEach(() => spies.splice(0).forEach((spy) => spy.mockRestore()));
  afterAll(() => app?.close());

  it.each([
    [404, 'Not Found', () => server().get('/api/nothing')],
    [409, 'Conflict', () => server().get('/api/probe/conflict')],
    [400, 'Bad Request', () => server().post('/api/probe').set('content-type', 'application/json').send('{')],
    [413, 'Payload Too Large', () => server().post('/api/probe').send({ text: 'x'.repeat(200_000) })],
  ])('[ER-01] answers %i in the common format', async (status, error, call) => {
    const response = await call().expect(status);
    expect(response.body).toEqual({ statusCode: status, message: expect.any(String), error });
    expect(response.headers['x-request-id']).toBeTruthy();
  });

  it('[LG-04] does not repeat the query string of an unknown path', async () => {
    const response = await server().get('/api/nothing?token=private-query').expect(404);
    expect(response.body.message).toBe('Cannot GET /api/nothing');
  });

  it.each(['boom', 'server-error'])('[ER-02] hides the cause of a 500 (%s)', async (path) => {
    const response = await server().get(`/api/probe/${path}`).expect(500);
    expect(response.body).toEqual({ statusCode: 500, message: 'Internal server error', error: 'Internal Server Error' });
  });

  it('[LG-06] logs a 500 once, on one line, with the request id and the stack', async () => {
    await server().get('/api/probe/boom').set('x-request-id', 'trace-500').expect(500);
    const errors = lines().filter((line) => line.level === 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ requestId: 'trace-500', msg: expect.stringContaining('does not exist') });
    expect(errors[0].stack).toContain('ProbeController');
    expect(reportError).toHaveBeenLastCalledWith(expect.any(Error), 'trace-500');
  });

  it('[ER-03] leaves the body of a failed health check alone', async () => {
    const response = await server().get('/api/probe/down').expect(503);
    expect(response.body).toEqual({ status: 'error', database: 'down' });
  });

  it('[LG-01] makes a request id and puts it in the header and in every log line of the request', async () => {
    const response = await server().get('/api/probe').expect(200);
    const id = response.headers['x-request-id'];
    expect(id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(lines().map((line) => line.requestId)).toEqual([id, id]);
    expect(lines()[1]).toMatchObject({ level: 'info', msg: 'request', method: 'GET', path: '/api/probe', status: 200 });
    expect(Date.parse(String(lines()[1].time))).not.toBeNaN();
    expect(lines()[1].ms).toEqual(expect.any(Number));
  });

  it('[LG-01] keeps the id after the body was read', async () => {
    await server().post('/api/probe').set('x-request-id', 'trace-post').send({ a: 1 }).expect(201);
    expect(lines().map((line) => line.requestId)).toEqual(['trace-post', 'trace-post']);
  });

  it('[LG-02] keeps a well-formed id of the caller', async () => {
    const response = await server().get('/api/probe').set('x-request-id', 'Abc_123-z').expect(200);
    expect(response.headers['x-request-id']).toBe('Abc_123-z');
  });

  it.each(['', 'x'.repeat(65), 'a b', '{"level":"error"}'])('[LG-02] replaces the id "%s"', async (sent) => {
    const response = await server().get('/api/probe').set('x-request-id', sent).expect(200);
    expect(response.headers['x-request-id']).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(response.headers['x-request-id']).not.toBe(sent);
  });

  it('[LG-03] does not mix up the ids of requests that run together', async () => {
    await Promise.all(['one', 'two', 'three'].map((id) => server().get(`/api/probe?${id}`).set('x-request-id', id)));
    const byId = (msg: string) => lines().filter((line) => line.msg === msg).map((line) => line.requestId);
    expect(byId('working').sort()).toEqual(['one', 'three', 'two']);
    expect(byId('request').sort()).toEqual(['one', 'three', 'two']);
  });

  it('[LG-04] never logs the query, the body, cookies or the authorization', async () => {
    await server()
      .post('/api/probe?token=private-query')
      .set('cookie', 'session=private-cookie')
      .set('authorization', 'Bearer private-token')
      .send({ note: 'private-body' })
      .expect(201);
    expect(output).toContain('"path":"/api/probe"');
    expect(output).not.toContain('private-');
  });

  it('logs the health check only when it fails', async () => {
    await server().get('/api/health').expect(200);
    expect(lines()).toEqual([]);
    await server().get('/api/health?down=1').expect(503);
    expect(lines()).toEqual([expect.objectContaining({ path: '/api/health', status: 503 })]);
  });
});
