import { ArgumentsHost, Body, Catch, ConflictException, Controller, ExceptionFilter, Get, INestApplication, InternalServerErrorException, Logger, Post, Query, Req, Res, ServiceUnavailableException } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { Request, Response } from 'express';
import { connect } from 'node:net';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { configureApp } from '../configure-app';
import { setupHttp } from '../http';
import { AppLogger } from '../logging/app-logger';
import { reportError } from './report-error';

jest.mock('./report-error', () => ({ reportError: jest.fn() }));

// Counts the handlers that have started, so that a test can leave while one is at work.
let entered = 0;
const pause = () => new Promise((resolve) => setTimeout(resolve, 100));

@Controller('probe')
class ProbeController {
  @Post('stream')
  async read(@Req() request: Request) {
    entered++;
    for await (const chunk of request) void chunk;
    return 'read';
  }

  @Get('slow')
  async slow() {
    entered++;
    await pause();
    return 'late';
  }

  @Post('late-failure')
  async lateFailure(@Req() request: Request): Promise<never> {
    entered++;
    await new Promise((resolve) => request.on('error', resolve).resume());
    throw new Error('the disk is full');
  }

  @Get('endless')
  endless(@Res() response: Response): void {
    entered++;
    response.write('started');
  }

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
  async check(@Query('down') down?: string, @Query('slow') slow?: string) {
    if (slow) {
      entered++;
      await pause();
    }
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

  const until = async (ready: () => boolean) => {
    for (let tries = 0; !ready() && tries < 200; tries++) await new Promise((resolve) => setTimeout(resolve, 5));
  };

  // Sends the start of a request over a socket of its own and closes it once the handler is at work.
  const leave = async (line: string, body = '') => {
    const before = entered;
    const socket = connect((app.getHttpServer().address() as AddressInfo).port, '127.0.0.1');
    const length = body ? `Content-Type: application/octet-stream\r\nContent-Length: ${body.length + 100}\r\n` : '';
    socket.on('error', () => {});
    socket.write(`${line} HTTP/1.1\r\nHost: api\r\n${length}\r\n${body}`);
    await until(() => entered > before);
    socket.destroy();
    await until(() => lines().some((entry) => entry.msg === 'request'));
    // An error of the request is handled after its line is written.
    await pause();
    await pause();
  };
  const requests = () => lines().filter((line) => line.msg === 'request');
  const errors = () => lines().filter((line) => line.level === 'error');

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [ProbeController, HealthProbe],
      providers: [{ provide: APP_FILTER, useClass: ModuleFilter }],
    }).compile();
    app = module.createNestApplication();
    app.useLogger(new AppLogger(true));
    setupHttp(app);
    configureApp(app);
    await app.listen(0, '127.0.0.1');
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

  it('[AB-01] [AB-03] logs a client that leaves during its upload as 499, and not as an error', async () => {
    jest.mocked(reportError).mockClear();
    await leave('POST /api/probe/stream', 'abc');
    expect(requests()).toEqual([expect.objectContaining({ path: '/api/probe/stream', status: 499 })]);
    expect(errors()).toEqual([]);
    expect(reportError).not.toHaveBeenCalled();
  });

  it('[AB-02] logs a client that leaves before the answer as 499', async () => {
    await leave('GET /api/probe/slow');
    expect(requests()).toEqual([expect.objectContaining({ path: '/api/probe/slow', status: 499 })]);
  });

  it('[AB-04] still reports a failure that comes after the client has left', async () => {
    jest.mocked(reportError).mockClear();
    await leave('POST /api/probe/late-failure', 'abc');
    expect(errors()).toEqual([expect.objectContaining({ msg: 'the disk is full' })]);
    expect(reportError).toHaveBeenCalledTimes(1);
  });

  it('[AB-05] keeps the status of an answer that had started', async () => {
    await leave('GET /api/probe/endless');
    expect(requests()).toEqual([expect.objectContaining({ path: '/api/probe/endless', status: 200 })]);
  });

  it('[AB-06] logs a health check that the client left', async () => {
    await leave('GET /api/health?slow=1');
    expect(requests()).toEqual([expect.objectContaining({ path: '/api/health', status: 499 })]);
  });

  it('logs the health check only when it fails', async () => {
    await server().get('/api/health').expect(200);
    expect(lines()).toEqual([]);
    await server().get('/api/health?down=1').expect(503);
    expect(lines()).toEqual([expect.objectContaining({ path: '/api/health', status: 503 })]);
  });
});
