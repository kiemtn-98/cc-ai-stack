package com.example.api.errors;

import io.sentry.Sentry;
import org.slf4j.MDC;

/** Reports the errors the exception handler catches. The request id is a tag, to match them with the logs. */
final class ErrorReporter {

    private ErrorReporter() {}

    static void report(Exception error) {
        Sentry.withScope(scope -> {
            String requestId = MDC.get("requestId");
            if (requestId != null) {
                scope.setTag("requestId", requestId);
            }
            Sentry.captureException(error);
        });
    }
}
