package com.example.api.files;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.example.api.security.SignedInAccount;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

/** The routes and the service over rows in memory; FilesIT runs them on PostgreSQL. */
class FilesTest {

    static class Memory implements FileStore {
        final List<StoredFile> rows = new ArrayList<>();
        boolean fail;
        boolean commitFails;

        @Override
        public long used(long owner) {
            return rows.stream()
                    .filter(f -> f.ownerId() == owner)
                    .mapToLong(StoredFile::size)
                    .sum();
        }

        @Override
        public Optional<StoredFile> add(StoredFile file, long quota, Runnable place) {
            if (used(file.ownerId()) + file.size() > quota) {
                return Optional.empty();
            }
            place.run();
            if (fail) {
                throw new NotSaved(new IllegalStateException("database gone"));
            }
            var saved = new StoredFile(
                    rows.size() + 1, file.ownerId(), file.key(), file.name(), file.type(), file.size(), Instant.now());
            rows.add(saved);
            if (commitFails) {
                throw new IllegalStateException("connection lost during commit");
            }
            return Optional.of(saved);
        }

        @Override
        public List<StoredFile> list(long owner, long before, int limit) {
            return rows.stream()
                    .filter(f -> f.ownerId() == owner && f.id() < before)
                    .sorted(Comparator.comparingLong(StoredFile::id).reversed())
                    .limit(limit)
                    .toList();
        }

        @Override
        public Optional<StoredFile> find(long owner, long id) {
            return rows.stream()
                    .filter(f -> f.id() == id && f.ownerId() == owner)
                    .findFirst();
        }

        @Override
        public boolean delete(long owner, long id) {
            return rows.removeIf(f -> f.id() == id && f.ownerId() == owner);
        }

        @Override
        public List<String> keys() {
            return rows.stream().map(StoredFile::key).toList();
        }
    }

    record Account(long id) implements SignedInAccount {}

    @TempDir
    Path dir;

    final Memory store = new Memory();
    FileService service;
    MockMvc mvc;

    @BeforeEach
    void setUp() {
        var environment = new MockEnvironment()
                .withProperty("FILES_DIR", dir.toString())
                .withProperty("FILES_MAX_BYTES", "100")
                .withProperty("FILES_QUOTA_BYTES", "150");
        service = new FileService(store, new StorageSettings(environment));
        mvc = MockMvcBuilders.standaloneSetup(new FilesController(service))
                .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver())
                .build();
        signIn(1);
    }

    @AfterEach
    void signOut() {
        SecurityContextHolder.clearContext();
    }

    static void signIn(long id) {
        SecurityContextHolder.getContext()
                .setAuthentication(UsernamePasswordAuthenticationToken.authenticated(new Account(id), null, List.of()));
    }

    static byte[] pdf(int length) {
        return ("%PDF-1.7" + ".".repeat(length - 8)).getBytes(StandardCharsets.UTF_8);
    }

    int send(byte[] content, String name) throws Exception {
        var request = post("/api/files")
                .param("name", name)
                .contentType("application/octet-stream")
                .content(content);
        return mvc.perform(request).andReturn().getResponse().getStatus();
    }

    List<String> stored(String folder) throws IOException {
        Path path = dir.resolve(folder);
        if (!Files.exists(path)) {
            return List.of();
        }
        try (var entries = Files.list(path)) {
            return entries.filter(Files::isRegularFile)
                    .map(p -> p.getFileName().toString())
                    .sorted()
                    .toList();
        }
    }

    @Test
    void st01UploadsListsDownloadsAndDeletes() throws Exception {
        assertThat(send(pdf(60), "hóa đơn.pdf")).isEqualTo(201);
        send(pdf(20), "b.pdf");
        var first = mvc.perform(get("/api/files?limit=1")).andReturn().getResponse();
        assertThat(first.getContentAsString(StandardCharsets.UTF_8))
                .contains("b.pdf")
                .contains(FilesController.encode(2))
                .doesNotContain("key");
        var second = mvc.perform(get("/api/files?cursor=" + FilesController.encode(2)))
                .andReturn()
                .getResponse();
        assertThat(second.getContentAsString(StandardCharsets.UTF_8)).contains("hóa đơn.pdf");
        var download = mvc.perform(get("/api/files/1/content")).andReturn().getResponse();
        assertThat(download.getContentAsByteArray()).isEqualTo(pdf(60));
        assertThat(download.getHeader("X-Content-Type-Options")).isEqualTo("nosniff");
        assertThat(download.getHeader("Content-Disposition")).startsWith("attachment; ");
        assertThat(mvc.perform(delete("/api/files/1")).andReturn().getResponse().getStatus())
                .isEqualTo(204);
        assertThat(stored("")).hasSize(1);
    }

    @ParameterizedTest
    @CsvSource({"GET,/api/files/1/content", "DELETE,/api/files/1", "DELETE,/api/files/abc", "GET,/api/files/0/content"})
    void st02HidesTheFilesOfOthers(String method, String path) throws Exception {
        send(pdf(20), "a.pdf");
        signIn(2);
        var request = method.equals("GET") ? get(path) : delete(path);
        assertThat(mvc.perform(request).andReturn().getResponse().getStatus()).isEqualTo(404);
        assertThat(store.rows).hasSize(1);
    }

    @Test
    void st03And04RefuseAndKeepNothing() throws Exception {
        assertThat(send(pdf(101), "a.pdf")).isEqualTo(413);
        assertThat(send(pdf(100_000), "a.pdf")).isEqualTo(413);
        assertThat(send("<html></html>".getBytes(StandardCharsets.UTF_8), "a.png"))
                .isEqualTo(415);
        assertThat(send(new byte[0], "a.png")).isEqualTo(400);
        assertThat(send(pdf(20), "..")).isEqualTo(400);
        store.fail = true;
        assertThatThrownBy(() -> service.upload(1, "a.pdf", new ByteArrayInputStream(pdf(20))))
                .hasMessageContaining("database gone");
        var broken = new InputStream() {
            @Override
            public int read() throws IOException {
                throw new IOException("cut off");
            }
        };
        assertThatThrownBy(() -> service.upload(1, "a.pdf", broken)).isInstanceOf(IOException.class);
        assertThat(stored("")).isEmpty();
        assertThat(stored("tmp")).isEmpty();
        // Whether a failed COMMIT saved the row is unknown: its content is kept.
        store.fail = false;
        store.commitFails = true;
        assertThatThrownBy(() -> service.upload(1, "a.pdf", new ByteArrayInputStream(pdf(20))))
                .hasMessage("connection lost during commit");
        assertThat(stored("")).hasSize(1);
    }

    @Test
    void st06StopsAtTheLimitsOfAnAccount() throws Exception {
        assertThat(send(pdf(100), "a.pdf")).isEqualTo(201);
        assertThat(send(pdf(51), "a.pdf")).isEqualTo(409);
        assertThat(send(pdf(50), "a.pdf")).isEqualTo(201);
        assertThat(send(pdf(10), "a.pdf")).isEqualTo(409);
        assertThat(stored("")).hasSize(2);
    }

    @Test
    void refusesAFourthUploadWhileThreeAreOnTheirWay() throws Exception {
        var arrived = new CountDownLatch(3);
        var release = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(3)) {
            var uploads = new ArrayList<Future<StoredFile>>();
            for (int i = 0; i < 3; i++) {
                var held = new ByteArrayInputStream(pdf(20)) {
                    @Override
                    public synchronized int read(byte[] buffer, int offset, int length) {
                        arrived.countDown();
                        try {
                            release.await(10, TimeUnit.SECONDS);
                        } catch (InterruptedException interrupted) {
                            Thread.currentThread().interrupt();
                        }
                        return super.read(buffer, offset, length);
                    }
                };
                uploads.add(pool.submit(() -> service.upload(1, "a.pdf", held)));
            }
            assertThat(arrived.await(10, TimeUnit.SECONDS)).isTrue();
            assertThat(send(pdf(20), "fourth.pdf")).isEqualTo(429);
            release.countDown();
            for (var upload : uploads) {
                upload.get(10, TimeUnit.SECONDS);
            }
        }
        assertThat(send(pdf(20), "later.pdf")).isEqualTo(201);
    }

    @Test
    void st07TakesOctetStreamOnly() throws Exception {
        for (var request : List.of(
                post("/api/files?name=a.pdf").content(pdf(20)),
                post("/api/files?name=a.pdf").contentType("text/plain").content(pdf(20)),
                post("/api/files?name=a.pdf").header("Content-Type", "nonsense").content(pdf(20)))) {
            assertThat(mvc.perform(request).andReturn().getResponse().getStatus())
                    .isEqualTo(415);
        }
    }

    @Test
    void refusesAWrongQueryOfTheList() throws Exception {
        for (String query : List.of("limit=0", "limit=101", "cursor=nonsense", "cursor=MA")) {
            assertThat(mvc.perform(get("/api/files?" + query))
                            .andReturn()
                            .getResponse()
                            .getStatus())
                    .isEqualTo(400);
        }
    }

    @ParameterizedTest
    @CsvSource({
        "../../etc/passwd, .._.._etc_passwd",
        "a\\b.png, a_b.png",
        "'txt.\u202egnp.exe', txt.gnp.exe",
    })
    void st05CleansTheName(String name, String clean) {
        assertThat(FileContent.cleanName(name)).isEqualTo(clean);
    }

    @Test
    void st04KnowsAFileByItsFirstBytes() {
        assertThat(FileContent.typeOf(new byte[] {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'}))
                .isEqualTo("image/png");
        assertThat(FileContent.typeOf(new byte[] {(byte) 0xff, (byte) 0xd8, (byte) 0xff}))
                .isEqualTo("image/jpeg");
        assertThat(FileContent.typeOf("RIFF0000WEBP".getBytes(StandardCharsets.UTF_8)))
                .isEqualTo("image/webp");
        assertThat(FileContent.typeOf("RIFF0000WAVE".getBytes(StandardCharsets.UTF_8)))
                .isNull();
        assertThat(FileContent.cleanName("x".repeat(256))).isNull();
        assertThat(FileContent.cleanName(null)).isNull();
        assertThat(FileContent.attachment("hóa \"1\".pdf"))
                .isEqualTo("attachment; filename=\"h_a _1_.pdf\"; filename*=UTF-8''h%C3%B3a+%221%22.pdf"
                        .replace("+", "%20"));
    }

    @Test
    void stopsTheStartOverAWrongVariable() {
        var environment = new MockEnvironment().withProperty("FILES_QUOTA_BYTES", "-1");
        assertThatThrownBy(() -> new StorageEnvironmentCheck().postProcessEnvironment(environment, null))
                .hasMessageContaining("FILES_QUOTA_BYTES");
    }

    @Test
    void lengthensWhatTomcatReadsOfARefusedUpload() {
        var factory = new org.springframework.boot.tomcat.servlet.TomcatServletWebServerFactory();
        var settings = new StorageSettings(new MockEnvironment().withProperty("FILES_MAX_BYTES", "100"));
        new StorageServer().refusedUploads(settings).customize(factory);
        var connector = new org.apache.catalina.connector.Connector();
        factory.getConnectorCustomizers().forEach(customizer -> customizer.customize(connector));
        assertThat(((org.apache.coyote.http11.AbstractHttp11Protocol<?>) connector.getProtocolHandler())
                        .getMaxSwallowSize())
                .isEqualTo(200);
    }

    @Test
    void namesAWrongVariable() {
        var environment = new MockEnvironment().withProperty("FILES_MAX_BYTES", "10MB");
        assertThatThrownBy(() -> new StorageSettings(environment)).hasMessageContaining("FILES_MAX_BYTES");
        assertThat(new StorageSettings(new MockEnvironment()).maxBytes()).isEqualTo(10 * 1024 * 1024);
    }

    void put(String name, int days) throws IOException {
        Path path = dir.resolve(name);
        Files.createDirectories(path.getParent());
        Files.writeString(path, "x");
        Files.setLastModifiedTime(path, FileTime.from(Instant.now().minus(Duration.ofDays(days))));
    }

    static String key(int last) {
        return "00000000-0000-0000-0000-00000000000" + last;
    }

    @Test
    void st13CleansOnlyOldFilesWithoutARow() throws Exception {
        assertThat(service.clean(false, false)).isZero();
        put(key(1), 8);
        assertThatThrownBy(() -> service.clean(false, false)).hasMessageContaining("DATABASE_URL");
        store.rows.add(new StoredFile(1, 1, key(0), "a", "application/pdf", 1, Instant.now()));
        put(key(0), 8);
        put(key(2), 0);
        put("tmp/" + key(3), 2);
        put("tmp/" + key(4), 0);
        put("photo.jpg", 30);
        assertThat(service.clean(false, true)).isEqualTo(2);
        var arguments = new org.springframework.boot.DefaultApplicationArguments("--force");
        new CleanFiles(service).run(arguments);
        assertThat(stored("")).containsExactly(key(0), key(2), "photo.jpg");
        assertThat(stored("tmp")).containsExactly(key(4));
    }
}
