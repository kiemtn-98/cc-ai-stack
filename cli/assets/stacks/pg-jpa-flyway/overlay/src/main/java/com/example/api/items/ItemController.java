package com.example.api.items;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.data.domain.Limit;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** Sample resource showing the layers. Replace it with the first real feature. */
@RestController
@RequestMapping("/api/items")
class ItemController {

    private static final int MAX_LIMIT = 100;

    private final ItemRepository items;

    ItemController(ItemRepository items) {
        this.items = items;
    }

    @GetMapping
    ItemPage list(
            @RequestParam(defaultValue = "20") int limit,
            @RequestParam(required = false) String cursor,
            HttpServletRequest request) {
        // "limit=" would get the default: an empty value is refused like any other wrong one.
        if (limit < 1 || limit > MAX_LIMIT || "".equals(request.getParameter("limit"))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "limit must be between 1 and " + MAX_LIMIT);
        }
        long before = cursor == null ? Long.MAX_VALUE : ItemPage.decode(cursor);
        return ItemPage.of(items.findByIdLessThanOrderByIdDesc(before, Limit.of(limit + 1)), limit);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    ItemResponse create(@Valid @RequestBody CreateItemRequest body) {
        return ItemResponse.of(items.save(new Item(body.title())));
    }
}
