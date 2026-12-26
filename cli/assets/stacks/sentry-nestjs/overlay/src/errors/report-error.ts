import * as Sentry from '@sentry/nestjs';

// The request id is a tag, so an event in Sentry can be matched with its log lines.
export function reportError(error: unknown, requestId: string | undefined): void {
  Sentry.withScope((scope) => {
    if (requestId) scope.setTag('requestId', requestId);
    Sentry.captureException(error);
  });
}
