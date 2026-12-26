package com.example.api.config;

import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.springframework.boot.Banner;
import org.springframework.boot.SpringApplication;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

/**
 * Checks the variables of the application before it starts, next to DATABASE_URL. A message names the variable and
 * never shows its value.
 */
public final class EnvironmentCheck {

    /** A scheme and a host, without a path. "*" is accepted and ignored by the CORS setup. */
    private static final Pattern ORIGIN = Pattern.compile("https?://[^/?#@\\s]+/*");

    private EnvironmentCheck() {}

    public static void check(ConfigurableEnvironment environment, SpringApplication application) {
        Map<String, Object> properties = new HashMap<>();

        String port = environment.getProperty("PORT");
        if (port != null && port.isBlank()) {
            properties.put("server.port", "3001");
        } else if (port != null && !(port.matches("\\d{1,5}") && between(Integer.parseInt(port), 1, 65535))) {
            throw new IllegalStateException("PORT must be a number from 1 to 65535");
        }

        boolean origins = Arrays.stream(
                        environment.getProperty("CORS_ORIGINS", "").split(","))
                .map(String::strip)
                .allMatch(origin -> origin.isEmpty()
                        || origin.equals("*")
                        || ORIGIN.matcher(origin).matches());
        if (!origins) {
            throw new IllegalStateException(
                    "CORS_ORIGINS must list origins such as https://example.com, separated by commas");
        }

        String format = environment.getProperty("LOG_FORMAT", "");
        if (!List.of("", "json", "text").contains(format)) {
            throw new IllegalStateException("LOG_FORMAT must be \"json\" or \"text\"");
        }
        if (format.equals("json")) {
            properties.put("logging.structured.format.console", "com.example.api.logging.JsonLogFormatter");
            // The banner is not JSON.
            if (application != null) {
                application.setBannerMode(Banner.Mode.OFF);
            }
        }
        environment.getPropertySources().addFirst(new MapPropertySource("checkedEnvironment", properties));
    }

    private static boolean between(int value, int lowest, int highest) {
        return value >= lowest && value <= highest;
    }
}
