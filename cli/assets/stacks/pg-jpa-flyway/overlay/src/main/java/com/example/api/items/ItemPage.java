package com.example.api.items;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** One page of items; "nextCursor" is null on the last one. */
record ItemPage(List<ItemResponse> items, String nextCursor) {

    /** "rows" holds one item more than the page when there is a next one. */
    static ItemPage of(List<Item> rows, int limit) {
        List<ItemResponse> page =
                rows.stream().limit(limit).map(ItemResponse::of).toList();
        return new ItemPage(page, rows.size() > limit ? encode(page.getLast().id()) : null);
    }

    /** Opaque to clients, so what is inside can change without breaking them. */
    static String encode(long id) {
        return Base64.getUrlEncoder()
                .withoutPadding()
                .encodeToString(Long.toString(id).getBytes(StandardCharsets.UTF_8));
    }

    static long decode(String cursor) {
        try {
            long id = Long.parseLong(new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8));
            // One id has one cursor: padding or a sign would give it a second.
            if (id > 0 && encode(id).equals(cursor)) {
                return id;
            }
        } catch (IllegalArgumentException notACursor) {
            // Not Base64 or not a number: answered below.
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "cursor is not valid");
    }
}
