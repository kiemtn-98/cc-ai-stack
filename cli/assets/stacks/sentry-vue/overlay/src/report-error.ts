// Errors caught by an error screen do not reach the error handler of the app, so they are sent from here.
import * as Sentry from '@sentry/vue';

export function reportRenderError(error: unknown): void {
  Sentry.captureException(error);
}
