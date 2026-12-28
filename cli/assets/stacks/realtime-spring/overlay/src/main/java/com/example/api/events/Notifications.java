package com.example.api.events;

import java.sql.SQLException;
import java.time.Duration;
import java.util.List;

/** What the hub needs from PostgreSQL. */
interface Notifications extends AutoCloseable {

    /** Waits at most that long for what was announced. */
    List<String> read(Duration wait) throws SQLException;

    /** Fails when the database no longer answers. */
    void ping() throws SQLException;

    @Override
    void close() throws SQLException;

    interface Source {
        Notifications open() throws SQLException;
    }
}
