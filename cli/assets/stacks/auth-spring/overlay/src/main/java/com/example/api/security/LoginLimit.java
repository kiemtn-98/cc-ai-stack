package com.example.api.security;

import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

/** Kept in the memory of one process: with more than one instance, each counts on its own. */
@Component
@ConditionalOnWebApplication
class LoginLimit {

    static final int ATTEMPTS = 10;
    static final long WINDOW_MS = 15 * 60 * 1000;
    static final int MAX_KEYS = 10_000;

    private record Entry(int count, long until) {}

    private final Map<String, Entry> entries = new LinkedHashMap<>();

    /** Counted before the password is checked, so attempts sent at once are counted too. */
    synchronized void attempt(String key, long now) {
        Entry entry = entries.get(key);
        if (entry == null || entry.until() <= now) {
            prune(now);
            entry = new Entry(0, now + WINDOW_MS);
        }
        if (entry.count() >= ATTEMPTS) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Too many attempts, try again later");
        }
        entries.put(key, new Entry(entry.count() + 1, entry.until()));
    }

    synchronized void reset(String key) {
        entries.remove(key);
    }

    synchronized int size() {
        return entries.size();
    }

    // Keeps made-up emails from filling the memory: expired ones go first, then the oldest.
    private void prune(long now) {
        if (entries.size() < MAX_KEYS) {
            return;
        }
        entries.values().removeIf(entry -> entry.until() <= now);
        var oldest = entries.keySet().iterator();
        while (entries.size() >= MAX_KEYS) {
            oldest.next();
            oldest.remove();
        }
    }
}
