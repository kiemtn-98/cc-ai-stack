package com.example.api.files;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.BasicFileAttributes;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
class FileService {

    /** What one account may send at once: each upload takes disk space before its limit is checked. */
    static final int UPLOADS_AT_ONCE = 3;

    /** The names this service gives its files. Nothing else is ever removed. */
    private static final Pattern KEY = Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");

    private final FileStore store;
    private final StorageSettings settings;
    private final Map<Long, Integer> running = new ConcurrentHashMap<>();

    FileService(FileStore store, StorageSettings settings) {
        this.store = store;
        this.settings = settings;
    }

    private record Received(long size, byte[] head) {}

    private static ResponseStatusException refusal(HttpStatus status, String reason) {
        return new ResponseStatusException(status, reason);
    }

    private static ResponseStatusException full() {
        return refusal(HttpStatus.CONFLICT, "Not enough space left for this file");
    }

    /** Writes the body to the disk as it arrives. The size is counted here: Content-Length is only a claim. */
    private Received receive(InputStream body, Path path) throws IOException {
        long size = 0;
        byte[] head = new byte[0];
        byte[] chunk = new byte[32 * 1024];
        try (OutputStream file = Files.newOutputStream(path, StandardOpenOption.CREATE_NEW)) {
            // Past the limit the rest is read so that the client sees the answer, but not without end.
            for (int read; size <= 2 * settings.maxBytes() && (read = body.read(chunk)) >= 0; ) {
                size += read;
                if (size <= settings.maxBytes()) {
                    head = FileContent.grow(head, chunk, read);
                    file.write(chunk, 0, read);
                }
            }
        }
        if (size > settings.maxBytes()) {
            throw refusal(HttpStatus.CONTENT_TOO_LARGE, "A file may have at most " + settings.maxBytes() + " bytes");
        }
        return new Received(size, head);
    }

    /**
     * Stores one file of the account. The content is in place before the row is: a failure in between leaves a file
     * nobody sees, never a row without a file.
     */
    StoredFile upload(long owner, String name, InputStream body) throws IOException {
        if (running.merge(owner, 1, Integer::sum) > UPLOADS_AT_ONCE) {
            done(owner);
            throw refusal(HttpStatus.TOO_MANY_REQUESTS, "Too many uploads at once");
        }
        Path temporary = settings.dir().resolve("tmp").resolve(UUID.randomUUID().toString());
        try {
            // An account that is full sends nothing to the disk.
            if (store.used(owner) >= settings.quotaBytes()) {
                throw full();
            }
            Files.createDirectories(temporary.getParent());
            Received received = receive(body, temporary);
            if (received.size() == 0) {
                throw refusal(HttpStatus.BAD_REQUEST, "the file is empty");
            }
            String type = FileContent.typeOf(received.head());
            if (type == null) {
                throw refusal(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Only PNG, JPEG, WebP and PDF files are accepted");
            }
            return keep(
                    new StoredFile(0, owner, UUID.randomUUID().toString(), name, type, received.size(), null),
                    temporary);
        } finally {
            try {
                Files.deleteIfExists(temporary);
            } finally {
                done(owner);
            }
        }
    }

    private void done(long owner) {
        running.computeIfPresent(owner, (id, count) -> count > 1 ? count - 1 : null);
    }

    private StoredFile keep(StoredFile file, Path temporary) throws IOException {
        Path path = settings.dir().resolve(file.key());
        // After a failed COMMIT the row may exist: the content stays, and "clean" takes it if there is no row.
        try {
            var added = store.add(file, settings.quotaBytes(), () -> move(temporary, path));
            return added.orElseThrow(FileService::full);
        } catch (FileStore.NotSaved notSaved) {
            Files.deleteIfExists(path);
            throw notSaved;
        }
    }

    private static void move(Path from, Path to) {
        try {
            Files.move(from, to, StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException error) {
            throw new UncheckedIOException(error);
        }
    }

    List<StoredFile> list(long owner, long before, int limit) {
        return store.list(owner, before, limit);
    }

    /** A file of someone else answers like a file that does not exist. */
    StoredFile find(long owner, long id) {
        return store.find(owner, id).orElseThrow(() -> refusal(HttpStatus.NOT_FOUND, "No such file"));
    }

    Path contentOf(StoredFile file) {
        return settings.dir().resolve(file.key());
    }

    /** The row first: if removing the content fails, "clean" takes it later. */
    void remove(long owner, long id) throws IOException {
        StoredFile file = find(owner, id);
        if (!store.delete(owner, id)) {
            throw refusal(HttpStatus.NOT_FOUND, "No such file");
        }
        Files.deleteIfExists(contentOf(file));
    }

    /** The files of this service in a folder. A folder that is not there yet has none. */
    private static List<Path> stored(Path folder) throws IOException {
        try (var entries = Files.list(folder)) {
            return entries.filter(path -> Files.isRegularFile(path)
                            && KEY.matcher(path.getFileName().toString()).matches())
                    .toList();
        } catch (NoSuchFileException notThere) {
            return List.of();
        }
    }

    /**
     * Removes what no row points to and is too old to be an upload on its way, and says how many. When there are files
     * but the database knows none of them, it is most likely the wrong database: "force" removes them.
     */
    int clean(boolean force, boolean dryRun) throws IOException {
        var keys = new HashSet<>(store.keys());
        List<Path> files = stored(settings.dir());
        List<Path> orphans = files.stream()
                .filter(path -> !keys.contains(path.getFileName().toString()))
                .toList();
        if (!force && !orphans.isEmpty() && orphans.size() == files.size()) {
            throw new IllegalStateException("The database knows none of the " + files.size() + " files in "
                    + settings.dir() + ". Check DATABASE_URL and FILES_DIR, or run again with --force.");
        }
        var old = new ArrayList<Path>();
        for (Path path : orphans) {
            addIfOlder(old, path, Duration.ofDays(7));
        }
        for (Path path : stored(settings.dir().resolve("tmp"))) {
            addIfOlder(old, path, Duration.ofDays(1));
        }
        if (!dryRun) {
            for (Path path : old) {
                Files.deleteIfExists(path);
            }
        }
        return old.size();
    }

    private static void addIfOlder(List<Path> old, Path path, Duration age) throws IOException {
        try {
            var changed = Files.readAttributes(path, BasicFileAttributes.class).lastModifiedTime();
            if (changed.toInstant().isBefore(Instant.now().minus(age))) {
                old.add(path);
            }
        } catch (NoSuchFileException movedMeanwhile) {
            // An upload that just finished has moved its temporary file.
        }
    }
}
