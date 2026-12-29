import { STATUS_CODES } from 'node:http';
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { currentRequestId } from '../logging/request-context';
import { reportError } from './report-error';

type HttpError = { statusCode?: number; status?: number; message?: string; expose?: boolean };

// The body parser and similar middleware throw plain errors that say which 4xx status they mean.
function middlewareStatus(error: unknown): number | undefined {
  const { statusCode, status, expose } = (error ?? {}) as HttpError;
  const code = statusCode ?? status;
  return expose && code && code >= 400 && code < 500 ? code : undefined;
}

// Every error answers { statusCode, message, error }. The cause of a 500 is logged, never sent.
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    // The client left while its body was arriving: nothing failed here, and nobody is left to answer.
    if (host.switchToHttp().getRequest<Request>().errored === exception) return;
    const known = exception instanceof HttpException;
    const status = known ? exception.getStatus() : (middlewareStatus(exception) ?? 500);

    if (status === 500 || (!known && status > 500)) {
      const error = exception instanceof Error ? exception : new Error(String(exception));
      this.logger.error(error.message, error.stack);
      if (!known) reportError(exception, currentRequestId());
    }
    if (response.headersSent) {
      response.end();
      return;
    }

    let message: unknown = 'Internal server error';
    if (status !== 500) {
      const body = known ? exception.getResponse() : (exception as HttpError);
      // A body of its own, such as the health check's, is sent as it is.
      if (known && typeof body === 'object' && !('message' in body) && !('statusCode' in body)) {
        response.status(status).json(body);
        return;
      }
      message = typeof body === 'string' ? body : ((body as HttpError).message ?? STATUS_CODES[status]);
      // Nest names the whole URL of an unknown path: the query string can hold a secret.
      if (status === 404 && typeof message === 'string' && message.startsWith('Cannot ')) message = message.split('?')[0];
    }
    response.status(status).json({ statusCode: status, message, error: STATUS_CODES[status] });
  }
}
