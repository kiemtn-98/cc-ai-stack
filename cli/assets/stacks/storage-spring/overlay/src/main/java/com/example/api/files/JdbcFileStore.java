package com.example.api.files;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Repository
class JdbcFileStore implements FileStore {

    /** A number no other advisory lock of this database uses. */
    private static final int QUOTA_LOCK = 4711;

    private static final String SELECT = "SELECT id, owner_id, key, name, type, size, created_at FROM files ";

    private final JdbcClient jdbc;
    private final TransactionTemplate transaction;

    JdbcFileStore(JdbcClient jdbc, PlatformTransactionManager transactions) {
        this.jdbc = jdbc;
        this.transaction = new TransactionTemplate(transactions);
    }

    private static StoredFile row(ResultSet row, int number) throws SQLException {
        return new StoredFile(
                row.getLong("id"),
                row.getLong("owner_id"),
                row.getString("key"),
                row.getString("name"),
                row.getString("type"),
                row.getLong("size"),
                row.getObject("created_at", OffsetDateTime.class).toInstant());
    }

    @Override
    public long used(long owner) {
        return jdbc.sql("SELECT COALESCE(SUM(size), 0)::bigint FROM files WHERE owner_id = ?")
                .param(owner)
                .query(Long.class)
                .single();
    }

    @Override
    public Optional<StoredFile> add(StoredFile file, long quota, Runnable place) {
        return transaction.execute(status -> {
            jdbc.sql("SELECT pg_advisory_xact_lock(?, ?)")
                    .params(QUOTA_LOCK, (int) file.ownerId())
                    .query((row, number) -> 0)
                    .list();
            if (used(file.ownerId()) + file.size() > quota) {
                return Optional.<StoredFile>empty();
            }
            try {
                place.run();
                return Optional.of(insert(file));
            } catch (RuntimeException error) {
                throw new NotSaved(error);
            }
        });
    }

    private StoredFile insert(StoredFile file) {
        return jdbc.sql("INSERT INTO files (owner_id, key, name, type, size) VALUES (?, ?, ?, ?, ?) "
                        + "RETURNING id, owner_id, key, name, type, size, created_at")
                .params(file.ownerId(), file.key(), file.name(), file.type(), file.size())
                .query(JdbcFileStore::row)
                .single();
    }

    @Override
    public List<StoredFile> list(long owner, long before, int limit) {
        return jdbc.sql(SELECT + "WHERE owner_id = ? AND id < ? ORDER BY id DESC LIMIT ?")
                .params(owner, before, limit)
                .query(JdbcFileStore::row)
                .list();
    }

    @Override
    public Optional<StoredFile> find(long owner, long id) {
        return jdbc.sql(SELECT + "WHERE id = ? AND owner_id = ?")
                .params(id, owner)
                .query(JdbcFileStore::row)
                .optional();
    }

    @Override
    public boolean delete(long owner, long id) {
        return jdbc.sql("DELETE FROM files WHERE id = ? AND owner_id = ?")
                        .params(id, owner)
                        .update()
                > 0;
    }

    @Override
    public List<String> keys() {
        return jdbc.sql("SELECT key FROM files").query(String.class).list();
    }
}
