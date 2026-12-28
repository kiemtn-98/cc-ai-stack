package com.example.api.files;

import java.util.List;
import java.util.Optional;

/** Where the rows live. */
interface FileStore {

    /** A failure before the COMMIT: the row certainly does not exist, so its content can go. */
    class NotSaved extends RuntimeException {

        NotSaved(Throwable cause) {
            super(cause);
        }
    }

    long used(long owner);

    /**
     * Creates the row if the account stays within "quota", after "place" has put the content in its place. One call of
     * an account at a time gets that far. Empty when there is not enough space.
     */
    Optional<StoredFile> add(StoredFile file, long quota, Runnable place);

    /** Newest first, those with an id below "before". */
    List<StoredFile> list(long owner, long before, int limit);

    Optional<StoredFile> find(long owner, long id);

    boolean delete(long owner, long id);

    List<String> keys();
}
