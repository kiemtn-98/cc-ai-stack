import { EventEmitter } from 'node:events';
import type { Response } from 'express';
import type { Client } from 'pg';
import { EventsController } from './events.controller';
import { EventsService, HEARTBEAT_MS, RETRY_MS } from './events.service';

const database = () => {
  const client = Object.assign(new EventEmitter(), {
    connect: jest.fn(async () => undefined),
    query: jest.fn(async () => undefined),
    end: jest.fn(async () => undefined),
  });
  return client;
};

class FakeResponse extends EventEmitter {
  sent: string[] = [];
  writableEnded = false;
  writableLength = 0;
  full = false;
  status = jest.fn(() => ({ set: jest.fn() }));
  write = jest.fn((text: string) => {
    this.sent.push(text);
    return !this.full;
  });
  end = jest.fn(() => {
    this.writableEnded = true;
    this.emit('close');
  });
  destroy = jest.fn(() => this.emit('close'));
}

const response = () => new FakeResponse();

const subscriber = (account = '1', valid = () => true) => ({ account, limit: 2, valid });

describe('events', () => {
  let service: EventsService;
  let clients: ReturnType<typeof database>[];
  const settle = () => jest.advanceTimersByTimeAsync(0);
  const open = (who = subscriber()) => {
    const stream = response();
    service.add(stream as unknown as Response, who);
    return stream;
  };

  beforeEach(async () => {
    jest.useFakeTimers();
    clients = [];
    service = new EventsService();
    service.connect = () => {
      const client = database();
      clients.push(client);
      return client as unknown as Client;
    };
    await service.onModuleInit();
    await settle();
  });

  afterEach(async () => {
    await service.onModuleDestroy();
    jest.useRealTimers();
  });

  it('passes on what the database announces', () => {
    const stream = open();
    clients[0]!.emit('notification', { payload: 'items' });
    clients[0]!.emit('notification', {});
    expect(clients[0]!.query).toHaveBeenCalledWith('LISTEN app_events');
    expect(stream.sent).toEqual([': connected\n\n', 'data: items\n\n', 'data: \n\n']);
  });

  it('[RT-15] listens again after the connection is lost and has every list read again', async () => {
    const stream = open();
    clients[0]!.emit('error', new Error('gone'));
    clients[0]!.emit('end');
    await jest.advanceTimersByTimeAsync(RETRY_MS);
    expect(clients).toHaveLength(2);
    expect(stream.sent).toContain('data: *\n\n');
  });

  it('[RT-15] notices a connection that died without a word', async () => {
    clients[0]!.query.mockRejectedValueOnce(new Error('Query read timeout'));
    await jest.advanceTimersByTimeAsync(HEARTBEAT_MS + RETRY_MS);
    expect(clients).toHaveLength(2);
  });

  it('tries again when it cannot connect', async () => {
    service.connect = () => {
      const client = database();
      client.connect.mockRejectedValue(new Error('refused'));
      clients.push(client);
      return client as unknown as Client;
    };
    clients[0]!.emit('end');
    await jest.advanceTimersByTimeAsync(2 * RETRY_MS);
    expect(clients.length).toBeGreaterThan(2);
  });

  it('[RT-18] limits the streams of an account and frees them when they close', () => {
    const first = open();
    open();
    expect(() => open()).toThrow('Too many open streams');
    open(subscriber('2'));
    first.emit('close');
    expect(() => open()).not.toThrow();
  });

  it('[RT-20] keeps a silent stream alive and ends one whose sign-in expired', async () => {
    let signedIn = true;
    const stream = open(subscriber('1', () => signedIn));
    await jest.advanceTimersByTimeAsync(HEARTBEAT_MS);
    expect(stream.sent.at(-1)).toBe(':\n\n');
    signedIn = false;
    await jest.advanceTimersByTimeAsync(HEARTBEAT_MS);
    expect(stream.end).toHaveBeenCalled();
    service.publish('items');
    expect(stream.sent).not.toContain('data: items\n\n');
  });

  it('closes a client that does not read', () => {
    const stream = open();
    stream.full = true;
    service.publish('items');
    expect(stream.destroy).not.toHaveBeenCalled();
    stream.writableLength = 100_000;
    service.publish('items');
    expect(stream.destroy).toHaveBeenCalled();
  });

  it('[RT-17] ends every stream when the server stops', async () => {
    const stream = open();
    await service.onModuleDestroy();
    expect(stream.end).toHaveBeenCalled();
    clients[0]!.emit('end');
    await jest.advanceTimersByTimeAsync(RETRY_MS);
    expect(clients).toHaveLength(1);
    expect(() => open()).toThrow('The server is stopping');
  });

  it('opens a stream through the controller, and connects to DATABASE_URL', () => {
    const stream = response();
    const request = { headers: {}, user: { id: 7 } };
    new EventsController(service).stream(request as never, stream as unknown as Response);
    expect(stream.sent).toEqual([': connected\n\n']);
    expect(new EventsService().connect().constructor.name).toBe('Client');
  });
});
