package com.example.api.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.mock.env.MockEnvironment;

class EnvironmentCheckTest {

    @Test
    void acceptsTheDefaultsAndEmptyValues() {
        MockEnvironment empty = new MockEnvironment();
        EnvironmentCheck.check(empty, null);
        assertThat(empty.getProperty("server.port")).isNull();

        MockEnvironment blank = new MockEnvironment()
                .withProperty("PORT", "")
                .withProperty("CORS_ORIGINS", "http://localhost:8081/, *, ")
                .withProperty("LOG_FORMAT", "");
        EnvironmentCheck.check(blank, null);
        assertThat(blank.getProperty("server.port")).isEqualTo("3001");
        assertThat(blank.getProperty("logging.structured.format.console")).isNull();
    }

    @Test
    void writesJsonLinesWithLogFormatJson() {
        MockEnvironment environment = new MockEnvironment().withProperty("LOG_FORMAT", "json");
        EnvironmentCheck.check(environment, null);
        assertThat(environment.getProperty("logging.structured.format.console"))
                .isEqualTo("com.example.api.logging.JsonLogFormatter");
    }

    @ParameterizedTest
    @CsvSource({
        "PORT, secret-pass",
        "PORT, 0",
        "PORT, 70000",
        "CORS_ORIGINS, secret-pass",
        "CORS_ORIGINS, http://localhost:8081/secret-pass",
        "LOG_FORMAT, secret-pass"
    })
    void stopsOnAWrongValueWithoutPrintingIt(String name, String value) {
        assertThatThrownBy(() -> EnvironmentCheck.check(new MockEnvironment().withProperty(name, value), null))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining(name)
                .hasMessageNotContaining("secret-pass");
    }
}
