package com.example.api.files;

import java.nio.file.Path;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/** FILES_DIR, FILES_MAX_BYTES and FILES_QUOTA_BYTES, read once: a wrong value stops the start-up. */
@Component
class StorageSettings {

    private static final long MEGABYTE = 1024 * 1024;

    private final Path dir;
    private final long maxBytes;
    private final long quotaBytes;

    StorageSettings(Environment environment) {
        // In a container FILES_DIR points at the volume; on your machine the files stay next to the app.
        String folder = environment.getProperty("FILES_DIR", "");
        this.dir = Path.of(folder.isEmpty() ? "data/files" : folder).toAbsolutePath();
        this.maxBytes = bytes(environment, "FILES_MAX_BYTES", 10 * MEGABYTE);
        this.quotaBytes = bytes(environment, "FILES_QUOTA_BYTES", 500 * MEGABYTE);
    }

    private static long bytes(Environment environment, String name, long fallback) {
        String value = environment.getProperty(name, "");
        if (value.isEmpty()) {
            return fallback;
        }
        if (!value.matches("[1-9]\\d{0,14}")) {
            throw new IllegalStateException(name + " must be a number of bytes greater than 0");
        }
        return Long.parseLong(value);
    }

    Path dir() {
        return dir;
    }

    long maxBytes() {
        return maxBytes;
    }

    long quotaBytes() {
        return quotaBytes;
    }
}
