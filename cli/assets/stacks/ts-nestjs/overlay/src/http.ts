import { INestApplication } from '@nestjs/common';
import { ApiExceptionFilter } from './errors/api-exception.filter';
import { requestLog } from './logging/request-log';

// The request id, the access log and the error format. Called before configureApp(), and apart from it:
// "cc-ai-stack add mobile expo" replaces configure-app.ts.
export function setupHttp(app: INestApplication): void {
  app.use(requestLog());
  app.useGlobalFilters(new ApiExceptionFilter());
}
