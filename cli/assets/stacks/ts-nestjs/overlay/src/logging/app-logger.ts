import { ConsoleLogger, LogLevel } from '@nestjs/common';
import { currentRequestId } from './request-context';

type Fields = Record<string, unknown>;

const isRequestLine = (message: unknown): message is Fields =>
  typeof message === 'object' && message !== null && (message as Fields).msg === 'request';

// One JSON object per line with LOG_FORMAT=json (the containers), the readable Nest format otherwise.
export class AppLogger extends ConsoleLogger {
  constructor(json = process.env.LOG_FORMAT === 'json') {
    super(json ? { json: true, colors: false } : {});
  }

  protected override printAsJson(
    message: unknown,
    options: { context: string; logLevel: LogLevel; writeStreamType?: 'stdout' | 'stderr'; errorStack?: unknown; error?: Error },
  ): void {
    const fields = isRequestLine(message) ? message : { msg: message };
    const line = {
      time: new Date().toISOString(),
      level: options.logLevel === 'log' ? 'info' : options.logLevel,
      ...fields,
      requestId: currentRequestId(),
      context: options.context || undefined,
      // An Error given to the logger arrives apart from its message.
      stack: options.errorStack ?? options.error?.stack,
    };
    process[options.writeStreamType ?? 'stdout'].write(`${JSON.stringify(line)}\n`);
  }

  protected override stringifyMessage(message: unknown, logLevel: LogLevel): string {
    const readable = isRequestLine(message) ? `${message.method} ${message.path} ${message.status} ${message.ms}ms` : message;
    return super.stringifyMessage(readable, logLevel);
  }

  protected override formatContext(context: string): string {
    const requestId = currentRequestId();
    return super.formatContext(context) + (requestId ? `[${requestId}] ` : '');
  }
}
