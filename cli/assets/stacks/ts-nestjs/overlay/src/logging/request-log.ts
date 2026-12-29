import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { requestContext } from './request-context';

// An id of the caller is kept only in this form, so that it cannot forge log lines.
const REQUEST_ID = /^[A-Za-z0-9_-]{1,64}$/;

// Gives every request an id, returned in X-Request-Id, and writes one line when it ends.
// The line has no query string, body or header: they carry personal data and secrets.
export function requestLog() {
  const logger = new Logger('Http');
  return (request: Request, response: Response, next: NextFunction): void => {
    const sent = request.headers['x-request-id'];
    const store = { requestId: typeof sent === 'string' && REQUEST_ID.test(sent) ? sent : randomUUID() };
    const started = Date.now();
    const path = request.originalUrl.split('?')[0];
    response.setHeader('X-Request-Id', store.requestId);
    response.on('close', () => {
      // Nothing was sent: the status is only the default of the route. 499, as nginx has it, says the client left first.
      const status = response.headersSent ? response.statusCode : 499;
      // The health check is called all the time: only its failures are worth a line.
      if (path === '/api/health' && status < 400) return;
      requestContext.run(store, () =>
        logger.log({ msg: 'request', method: request.method, path, status, ms: Date.now() - started }),
      );
    });
    requestContext.run(store, next);
  };
}
