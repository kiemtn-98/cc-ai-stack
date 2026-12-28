package com.example.api.files;

import com.example.api.security.SignedInAccount;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** Every route needs a sign-in, and each account sees its own files. */
@RestController
@RequestMapping("/api/files")
@ConditionalOnWebApplication
class FilesController {

    private static final int MAX_LIMIT = 100;

    private final FileService files;

    FilesController(FileService files) {
        this.files = files;
    }

    /** What the clients see: the key of the file on the disk stays here. */
    record FileView(long id, String name, String type, long size, Instant createdAt) {

        static FileView of(StoredFile file) {
            return new FileView(file.id(), file.name(), file.type(), file.size(), file.createdAt());
        }
    }

    record FilePage(List<FileView> items, String nextCursor) {}

    /** The body of the request is the file itself. */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    FileView upload(
            @RequestParam(required = false) String name,
            @AuthenticationPrincipal SignedInAccount account,
            HttpServletRequest request)
            throws IOException {
        // Checked here and not with "consumes", which takes a request without a type for bytes: another site can
        // send one of those, and no preflight would ask.
        String type = request.getContentType();
        // Compared as text: parsing a malformed one throws.
        if (type == null || !type.split(";", 2)[0].strip().equalsIgnoreCase(MediaType.APPLICATION_OCTET_STREAM_VALUE)) {
            throw new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Send application/octet-stream");
        }
        String clean = FileContent.cleanName(name);
        if (clean == null) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "name must be the name of the file, at most 255 characters");
        }
        return FileView.of(files.upload(account.id(), clean, request.getInputStream()));
    }

    @GetMapping
    FilePage list(
            @RequestParam(defaultValue = "20") int limit,
            @RequestParam(required = false) String cursor,
            @AuthenticationPrincipal SignedInAccount account) {
        if (limit < 1 || limit > MAX_LIMIT) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "limit must be between 1 and " + MAX_LIMIT);
        }
        long before = cursor == null ? Long.MAX_VALUE : decode(cursor);
        List<StoredFile> rows = files.list(account.id(), before, limit + 1);
        List<FileView> page = rows.stream().limit(limit).map(FileView::of).toList();
        return new FilePage(page, rows.size() > limit ? encode(page.getLast().id()) : null);
    }

    @GetMapping("/{id}/content")
    ResponseEntity<Resource> content(@PathVariable String id, @AuthenticationPrincipal SignedInAccount account) {
        StoredFile file = files.find(account.id(), idOf(id));
        // Always saved, never shown: a browser must not run what somebody uploaded.
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_TYPE, file.type())
                .header(HttpHeaders.CONTENT_DISPOSITION, FileContent.attachment(file.name()))
                .header("X-Content-Type-Options", "nosniff")
                .body(new FileSystemResource(files.contentOf(file)));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void remove(@PathVariable String id, @AuthenticationPrincipal SignedInAccount account) throws IOException {
        files.remove(account.id(), idOf(id));
    }

    private static long idOf(String value) {
        if (!value.matches("[1-9]\\d{0,17}")) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No such file");
        }
        return Long.parseLong(value);
    }

    static String encode(long id) {
        return Base64.getUrlEncoder()
                .withoutPadding()
                .encodeToString(Long.toString(id).getBytes(StandardCharsets.UTF_8));
    }

    private static long decode(String cursor) {
        try {
            long id = Long.parseLong(new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8));
            if (id > 0 && encode(id).equals(cursor)) {
                return id;
            }
        } catch (IllegalArgumentException notACursor) {
            // Not Base64 or not a number: answered below.
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "cursor is not valid");
    }
}
