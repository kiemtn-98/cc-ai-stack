package com.example.api.errors;

import static org.assertj.core.api.Assertions.assertThat;

import io.sentry.Sentry;
import io.sentry.SentryEvent;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;

class ErrorReporterTest {

    @AfterEach
    void close() {
        MDC.remove("requestId");
        Sentry.close();
    }

    @Test
    void tagsAReportedErrorWithTheRequestId() {
        List<SentryEvent> events = new ArrayList<>();
        Sentry.init(options -> {
            options.setDsn("https://publickey@sentry.invalid/1");
            options.setBeforeSend((event, hint) -> {
                events.add(event);
                // Nothing leaves the test.
                return null;
            });
        });
        MDC.put("requestId", "trace-sentry");
        ErrorReporter.report(new IllegalStateException("tagged error"));
        assertThat(events)
                .singleElement()
                .satisfies(event -> assertThat(event.getTag("requestId")).isEqualTo("trace-sentry"));
    }
}
