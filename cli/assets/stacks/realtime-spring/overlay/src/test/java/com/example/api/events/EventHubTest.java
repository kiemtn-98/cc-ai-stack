package com.example.api.events;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import java.io.IOException;
import java.sql.SQLException;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

class EventHubTest {

    /** Stands for PostgreSQL. */
    static class Database implements Notifications.Source {
        final BlockingQueue<String> news = new LinkedBlockingQueue<>();
        final AtomicInteger connections = new AtomicInteger();
        volatile boolean dead;

        @Override
        public Notifications open() {
            connections.incrementAndGet();
            return new Notifications() {
                @Override
                public List<String> read(Duration wait) {
                    try {
                        String topic = news.poll(wait.toMillis(), TimeUnit.MILLISECONDS);
                        return topic == null ? List.of() : List.of(topic);
                    } catch (InterruptedException error) {
                        throw new IllegalStateException(error);
                    }
                }

                @Override
                public void ping() throws SQLException {
                    if (dead) {
                        throw new SQLException("no answer");
                    }
                }

                @Override
                public void close() {}
            };
        }
    }

    private final Database database = new Database();
    private final EventHub hub =
            new EventHub(database, Duration.ofMillis(30), Duration.ofMillis(1), Duration.ofMillis(5));
    private final AtomicBoolean signedIn = new AtomicBoolean(true);

    @AfterEach
    void stop() {
        hub.stop();
    }

    private Subscriber subscriber(String account, int limit) {
        return new Subscriber(account, limit, signedIn::get);
    }

    private static String next(EventHub.Stream stream) throws InterruptedException {
        return stream.topics.poll(2, TimeUnit.SECONDS);
    }

    // [RT-18]
    @Test
    void limitsTheStreamsOfAnAccount() {
        var first = hub.open(subscriber("1", 2));
        hub.open(subscriber("1", 2));
        assertThatThrownBy(() -> hub.open(subscriber("1", 2)))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("429");
        hub.open(subscriber("2", 2));
        hub.close(first);
        hub.open(subscriber("1", 2));
    }

    // [RT-11] [RT-15]
    @Test
    void passesOnWhatIsAnnouncedAndListensAgainWhenTheDatabaseStopsAnswering() throws Exception {
        var stream = hub.open(subscriber("1", 5));
        assertThat(next(stream)).isEqualTo("*");
        database.news.add("items");
        assertThat(next(stream)).isEqualTo("items");
        database.dead = true;
        // Every new connection is announced with "*".
        assertThat(next(stream)).isEqualTo("*");
        assertThat(database.connections.get()).isGreaterThan(1);
    }

    // [RT-17]
    @Test
    void endsEveryStreamWhenStoppedAndRefusesNewOnes() throws Exception {
        var stream = hub.open(subscriber("1", 5));
        hub.stop();
        String last = next(stream);
        while (!"".equals(last)) {
            last = next(stream);
        }
        assertThat(hub.isRunning()).isFalse();
        assertThatThrownBy(() -> hub.open(subscriber("1", 5))).hasMessageContaining("503");
    }

    @Test
    void closesAClientThatDoesNotRead() throws Exception {
        var stream = hub.open(subscriber("1", 5));
        // The announcement of the new connection first, so that it cannot be taken for the end.
        assertThat(next(stream)).isEqualTo("*");
        for (int i = 0; i <= EventHub.MAX_WAITING; i++) {
            hub.publish("items");
        }
        assertThat(next(stream)).isEmpty();
    }

    // [RT-14] [RT-20]
    @Test
    void sendsHeartbeatsUntilTheSignInEnds() throws Exception {
        var emitter = mock(SseEmitter.class);
        var who = subscriber("1", 1);
        hub.send(hub.open(who), who, emitter);
        verify(emitter, Mockito.timeout(2000).atLeast(3)).send(Mockito.any(SseEmitter.SseEventBuilder.class));
        signedIn.set(false);
        verify(emitter, Mockito.timeout(2000)).complete();
        // Its place is free again.
        signedIn.set(true);
        hub.open(who);
    }

    @Test
    void forgetsAClientThatIsGone() throws Exception {
        var emitter = mock(SseEmitter.class);
        Mockito.doThrow(new IOException("gone")).when(emitter).send(Mockito.any(SseEmitter.SseEventBuilder.class));
        var who = subscriber("1", 1);
        hub.send(hub.open(who), who, emitter);
        verify(emitter, Mockito.timeout(2000)).completeWithError(Mockito.any());
        hub.open(who);
    }
}
