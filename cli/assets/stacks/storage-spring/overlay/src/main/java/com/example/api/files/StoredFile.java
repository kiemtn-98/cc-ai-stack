package com.example.api.files;

import java.time.Instant;

/** A row of the files table; its content is on the disk under "key". */
record StoredFile(long id, long ownerId, String key, String name, String type, long size, Instant createdAt) {}
