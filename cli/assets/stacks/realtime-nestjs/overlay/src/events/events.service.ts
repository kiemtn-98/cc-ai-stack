import { HttpException, HttpStatus, Injectable, Logger, OnModuleDestroy, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import type { Response } from 'express';
import { Client } from 'pg';
import type { Subscriber } from './access';

export const CHANNEL = 'app_events';
// Under the 30 and 60 seconds after which proxies and load balancers close a silent connection.
export const HEARTBEAT_MS = 25_000;
export const RETRY_MS = 2_000;
// A client that does not read is closed instead of being queued for without end.
const MAX_WAITING_BYTES = 64 * 1024;

type Stream = Subscriber & { response: Response };

/** Holds one "LISTEN" connection for this copy of the API and passes what arrives to the open streams. */
@Injectable()
export class EventsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventsService.name);
  private readonly streams = new Set<Stream>();
  private client?: Client;
  private heartbeat?: NodeJS.Timeout;
  private retry?: NodeJS.Timeout;
  private stopped = false;

  // The query limit is what finds a connection that died without a word, after a failover for example.
  connect = () => new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 3000, query_timeout: 5000, keepAlive: true });

  async onModuleInit(): Promise<void> {
    this.heartbeat = setInterval(() => this.beat(), HEARTBEAT_MS);
    // Not awaited: the API starts, and answers its health check, while the database is down.
    void this.listen();
  }

  private async listen(): Promise<void> {
    const client = this.connect();
    this.client = client;
    client.on('error', (error) => this.lose(client, error));
    client.on('end', () => this.lose(client));
    client.on('notification', ({ payload }) => this.publish(payload ?? ''));
    try {
      await client.connect();
      await client.query(`LISTEN ${CHANNEL}`);
      // What changed while nothing was heard is unknown: every list is read again.
      this.publish('*');
    } catch (error) {
      this.lose(client, error);
    }
  }

  private lose(client: Client, error?: unknown): void {
    if (this.client !== client || this.stopped) return;
    this.client = undefined;
    this.logger.warn(`Lost the connection that hears changes, trying again${error instanceof Error ? `: ${error.message}` : ''}`);
    void client.end().catch(() => undefined);
    this.retry = setTimeout(() => void this.listen(), RETRY_MS);
  }

  add(response: Response, subscriber: Subscriber): void {
    // The hooks of the shutdown run before the server stops accepting: a stream added now would never be ended.
    if (this.stopped) throw new ServiceUnavailableException('The server is stopping');
    const open = [...this.streams].filter(({ account }) => account === subscriber.account).length;
    if (open >= subscriber.limit) throw new HttpException('Too many open streams', HttpStatus.TOO_MANY_REQUESTS);
    response.status(200).set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      // For nginx, which would otherwise hold the events back.
      'X-Accel-Buffering': 'no',
    });
    const stream = { ...subscriber, response };
    this.streams.add(stream);
    response.on('close', () => this.streams.delete(stream));
    this.write(response, ': connected\n\n');
  }

  publish(topic: string): void {
    for (const { response } of this.streams) this.write(response, `data: ${topic}\n\n`);
  }

  private beat(): void {
    // A connection that only listens would not notice that the other end is gone.
    const client = this.client;
    void client?.query('SELECT 1').catch((error: unknown) => this.lose(client, error));
    for (const { response, valid } of this.streams) {
      // An expired sign-in ends the stream; the client renews it and connects again.
      if (valid()) this.write(response, ':\n\n');
      else response.end();
    }
  }

  private write(response: Response, text: string): void {
    if (response.writableEnded) return;
    if (!response.write(text) && response.writableLength > MAX_WAITING_BYTES) response.destroy();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    clearInterval(this.heartbeat);
    clearTimeout(this.retry);
    // The server waits for open requests before it stops, and these never end by themselves.
    for (const { response } of this.streams) response.end();
    await this.client?.end().catch(() => undefined);
  }
}
