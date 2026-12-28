package com.example.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.UUID;
import java.util.stream.Collectors;

/** Who the streams of EventsIT are opened as: a new account. */
final class EventsAccess {

    private EventsAccess() {}

    static String signIn(String url) throws Exception {
        String account =
                "{\"email\":\"events-" + UUID.randomUUID() + "@example.test\",\"password\":\"e2e-password-1234\"}";
        var answer = EventsIT.HTTP.send(
                HttpRequest.newBuilder(URI.create(url + "/api/auth/register"))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(account))
                        .build(),
                HttpResponse.BodyHandlers.discarding());
        assertThat(answer.statusCode()).isEqualTo(201);
        return answer.headers().allValues("set-cookie").stream()
                .map(cookie -> cookie.substring(0, cookie.indexOf(';')))
                .collect(Collectors.joining("; "));
    }

    /** [RT-13] [RT-18] A stream needs a sign-in, and the sixth of an account is refused. */
    static void checkLimits(String url) throws Exception {
        try (var anonymous = EventsIT.listen(url, "")) {
            assertThat(anonymous.status).isEqualTo(401);
        }
        String cookies = signIn(url);
        // Asking for the headers alone takes no place.
        var head = HttpRequest.newBuilder(URI.create(url + "/api/events"))
                .header("Cookie", cookies)
                .method("HEAD", HttpRequest.BodyPublishers.noBody())
                // A held stream would never answer.
                .timeout(java.time.Duration.ofSeconds(10))
                .build();
        for (int i = 0; i < 6; i++) {
            assertThat(EventsIT.HTTP
                            .send(head, HttpResponse.BodyHandlers.discarding())
                            .statusCode())
                    .isEqualTo(200);
        }
        var open = new ArrayList<EventsIT.Stream>();
        try {
            for (int i = 0; i < 5; i++) {
                var stream = EventsIT.listen(url, cookies);
                open.add(stream);
                stream.until(": connected");
            }
            try (var sixth = EventsIT.listen(url, cookies)) {
                assertThat(sixth.status).isEqualTo(429);
            }
        } finally {
            for (var stream : open) {
                stream.close();
            }
        }
    }
}
