package com.example.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

/** Two copies of the API on one database. */
class EventsIT {

    static final HttpClient HTTP = HttpClient.newHttpClient();

    /** The lines of one stream, read on a thread of their own so that a silent one does not block the test. */
    static final class Stream implements AutoCloseable {
        final int status;
        private final InputStream body;
        private final BlockingQueue<String> lines = new LinkedBlockingQueue<>();

        Stream(int status, InputStream body) {
            this.status = status;
            this.body = body;
            Thread.ofVirtual().start(() -> {
                try (var reader = new BufferedReader(new InputStreamReader(body, StandardCharsets.UTF_8))) {
                    for (String line = reader.readLine(); line != null; line = reader.readLine()) {
                        lines.add(line);
                    }
                } catch (java.io.IOException closed) {
                    // By the test.
                }
                lines.add("<end>");
            });
        }

        /** What arrived up to and with "expected". */
        String until(String expected) throws InterruptedException {
            var seen = new ArrayList<String>();
            while (true) {
                String line = lines.poll(10, TimeUnit.SECONDS);
                assertThat(line).as("waiting for %s after %s", expected, seen).isNotNull();
                seen.add(line);
                if (line.equals(expected)) {
                    return String.join("\n", seen);
                }
                assertThat(line).as("the stream ended: %s", seen).isNotEqualTo("<end>");
            }
        }

        @Override
        public void close() throws java.io.IOException {
            body.close();
        }
    }

    static Stream listen(String url, String cookies) throws Exception {
        var request = HttpRequest.newBuilder(URI.create(url + "/api/events")).header("Cookie", cookies);
        var response = HTTP.send(request.build(), HttpResponse.BodyHandlers.ofInputStream());
        return new Stream(response.statusCode(), response.body());
    }

    private static ConfigurableApplicationContext start() {
        return new SpringApplicationBuilder(Application.class).profiles("e2e").run("--server.port=0");
    }

    private static String url(ConfigurableApplicationContext copy) {
        return "http://localhost:" + copy.getEnvironment().getProperty("local.server.port");
    }

    private static void add(String url, String cookies) throws Exception {
        var answer = HTTP.send(
                HttpRequest.newBuilder(URI.create(url + "/api/items"))
                        .header("Content-Type", "application/json")
                        .header("Cookie", cookies)
                        .POST(HttpRequest.BodyPublishers.ofString("{\"title\":\"live\"}"))
                        .build(),
                HttpResponse.BodyHandlers.discarding());
        assertThat(answer.statusCode()).isEqualTo(201);
    }

    // [RT-11] [RT-12] [RT-15] [RT-17]
    @Test
    void announcesChangesToTheClientsOfEveryCopy() throws Exception {
        try (var one = start();
                var two = start()) {
            var jdbc = one.getBean(JdbcTemplate.class);
            String cookies = EventsAccess.signIn(url(one));
            // A copy starts to listen with its first stream: both do, before anything is written.
            try (var onOne = listen(url(one), cookies);
                    var onTwo = listen(url(two), cookies)) {
                onOne.until("data: *");
                onTwo.until("data: *");
                add(url(one), cookies);
                onTwo.until("data: items");
                onOne.until("data: items");

                // What a transaction that is undone wrote is not announced: the marker sent after it arrives first.
                try (var undone = jdbc.getDataSource().getConnection();
                        var statement = undone.createStatement()) {
                    undone.setAutoCommit(false);
                    statement.execute("INSERT INTO item (title) VALUES ('undone')");
                    undone.rollback();
                }
                jdbc.execute("SELECT pg_notify('app_events', 'marker')");
                assertThat(onOne.until("data: marker")).doesNotContain("data: items");

                // The database drops the listening connections, and they come back.
                jdbc.execute("SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                        + "WHERE datname = current_database() AND application_name = 'app-events'");
                onTwo.until("data: *");
                add(url(one), cookies);
                onTwo.until("data: items");

                EventsAccess.checkLimits(url(one));

                long asked = System.nanoTime();
                two.close();
                onTwo.until("<end>");
                // Well before the 30 seconds the server would give open requests.
                assertThat(Duration.ofNanos(System.nanoTime() - asked)).isLessThan(Duration.ofSeconds(8));
            }
        }
    }
}
