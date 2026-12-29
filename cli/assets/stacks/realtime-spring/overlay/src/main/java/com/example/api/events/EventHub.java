package com.example.api.events;

import java.io.IOException;
import java.sql.SQLException;
import java.time.Duration;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.jdbc.autoconfigure.JdbcConnectionDetails;
import org.springframework.context.SmartLifecycle;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * One "LISTEN" connection for this copy of the API, and what arrives on it goes to the open streams.
 *
 * <p>It stops before the web server does (the default phase): the server waits for open requests, and a stream never
 * ends by itself.
 */
@Component
class EventHub implements SmartLifecycle {

    private static final Logger log = LoggerFactory.getLogger(EventHub.class);
    /** A client that does not read is closed instead of being queued for without end. */
    static final int MAX_WAITING = 100;
    /** Ends a stream; no list is called like this. */
    private static final String END = "";

    private final Notifications.Source source;
    /**
     * Under the 30 and 60 seconds after which proxies and load balancers close a silent connection. Short also because
     * the server only learns that a client is gone from a write that fails: until then its place stays taken.
     */
    private final Duration heartbeat;

    private final Duration retry;
    private final Duration poll;
    private final Set<Stream> streams = ConcurrentHashMap.newKeySet();
    private volatile boolean stopped;
    private Thread listener;

    @Autowired
    EventHub(ObjectProvider<JdbcConnectionDetails> database) {
        this(
                () -> PostgresNotifications.open(database.getObject()),
                Duration.ofSeconds(10),
                Duration.ofSeconds(2),
                Duration.ofMillis(500));
    }

    EventHub(Notifications.Source source, Duration heartbeat, Duration retry, Duration poll) {
        this.source = source;
        this.heartbeat = heartbeat;
        this.retry = retry;
        this.poll = poll;
    }

    static final class Stream {
        final String account;
        final BlockingQueue<String> topics = new ArrayBlockingQueue<>(MAX_WAITING);

        Stream(String account) {
            this.account = account;
        }
    }

    /** Listening starts with the first stream, so that nothing connects while nobody listens. */
    synchronized Stream open(Subscriber who) {
        if (stopped) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "The server is stopping");
        }
        if (streams.stream().filter(s -> s.account.equals(who.account())).count() >= who.limit()) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Too many open streams");
        }
        var stream = new Stream(who.account());
        streams.add(stream);
        // Only now: the first "*" of the listener must find this stream.
        if (listener == null) {
            listener = Thread.ofPlatform().daemon().name("events-listen").start(this::listen);
        }
        return stream;
    }

    void close(Stream stream) {
        streams.remove(stream);
    }

    void publish(String topic) {
        for (Stream stream : streams) {
            if (!stream.topics.offer(topic)) {
                end(stream);
            }
        }
    }

    private void end(Stream stream) {
        streams.remove(stream);
        stream.topics.clear();
        stream.topics.offer(END);
    }

    /** Sends to one client until the stream is over. On a thread of its own: a slow client holds back nobody else. */
    void send(Stream stream, Subscriber who, SseEmitter emitter) {
        Thread.ofVirtual().name("events-send").start(() -> {
            try {
                emitter.send(SseEmitter.event().comment(" connected"));
                while (who.valid().getAsBoolean()) {
                    String topic = stream.topics.poll(heartbeat.toMillis(), TimeUnit.MILLISECONDS);
                    if (END.equals(topic)) {
                        break;
                    }
                    emitter.send(
                            topic == null
                                    ? SseEmitter.event().comment("")
                                    : SseEmitter.event().data(topic));
                }
                // Before the client can see the end: its next stream must find the place free.
                close(stream);
                emitter.complete();
            } catch (IOException | IllegalStateException error) {
                // The client is gone.
                close(stream);
                emitter.completeWithError(error);
            } catch (InterruptedException error) {
                Thread.currentThread().interrupt();
            } finally {
                close(stream);
            }
        });
    }

    private void listen() {
        while (!stopped) {
            try (Notifications notifications = source.open()) {
                // What changed while nothing was heard is unknown: every list is read again.
                publish("*");
                hear(notifications);
            } catch (SQLException | RuntimeException error) {
                if (!stopped) {
                    log.warn("Lost the connection that hears changes, trying again: {}", error.getMessage());
                    pause();
                }
            }
        }
    }

    private void hear(Notifications notifications) throws SQLException {
        long asked = System.nanoTime();
        // In short waits, so that a stop is noticed soon.
        while (!stopped) {
            notifications.read(poll).forEach(this::publish);
            // A connection that only listens would not notice that the other end is gone.
            if (System.nanoTime() - asked >= heartbeat.toNanos()) {
                notifications.ping();
                asked = System.nanoTime();
            }
        }
    }

    private void pause() {
        try {
            Thread.sleep(retry);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            stopped = true;
        }
    }

    @Override
    public synchronized void start() {
        stopped = false;
    }

    @Override
    public void stop() {
        Thread listening;
        synchronized (this) {
            stopped = true;
            streams.forEach(this::end);
            listening = listener;
            listener = null;
        }
        if (listening != null) {
            try {
                listening.join(Duration.ofSeconds(5));
            } catch (InterruptedException error) {
                Thread.currentThread().interrupt();
            }
        }
    }

    @Override
    public boolean isRunning() {
        return !stopped;
    }
}
