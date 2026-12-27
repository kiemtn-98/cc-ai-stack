// Errors caught by an error screen do not reach the global handlers of Sentry, so they are sent from here.
import * as Sentry from '@sentry/react-native';

export function reportRenderError(error: unknown): void {
  Sentry.captureException(error);
}
