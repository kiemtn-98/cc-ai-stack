package com.example.api.events;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Properties;
import org.postgresql.PGConnection;
import org.postgresql.PGNotification;
import org.springframework.boot.jdbc.autoconfigure.JdbcConnectionDetails;

/** A connection of its own, outside the pool: it is held for as long as the application runs. */
final class PostgresNotifications implements Notifications {

    private final Connection connection;

    private PostgresNotifications(Connection connection) {
        this.connection = connection;
    }

    static Notifications open(JdbcConnectionDetails database) throws SQLException {
        var properties = new Properties();
        if (database.getUsername() != null) {
            properties.setProperty("user", database.getUsername());
        }
        if (database.getPassword() != null) {
            properties.setProperty("password", database.getPassword());
        }
        // Seconds. Without them a database that is gone without a word would be waited for without end.
        properties.setProperty("connectTimeout", "3");
        properties.setProperty("socketTimeout", "5");
        // How "pg_stat_activity" tells this connection from those of the pool.
        properties.setProperty("ApplicationName", "app-events");
        var connection = DriverManager.getConnection(database.getJdbcUrl(), properties);
        try (Statement statement = connection.createStatement()) {
            statement.execute("LISTEN app_events");
        } catch (SQLException error) {
            connection.close();
            throw error;
        }
        return new PostgresNotifications(connection);
    }

    @Override
    public List<String> read(Duration wait) throws SQLException {
        PGNotification[] heard =
                connection.unwrap(PGConnection.class).getNotifications(Math.toIntExact(wait.toMillis()));
        return heard == null
                ? List.of()
                : Arrays.stream(heard).map(PGNotification::getParameter).toList();
    }

    @Override
    public void ping() throws SQLException {
        try (Statement statement = connection.createStatement()) {
            statement.execute("SELECT 1");
        }
    }

    @Override
    public void close() throws SQLException {
        connection.close();
    }
}
