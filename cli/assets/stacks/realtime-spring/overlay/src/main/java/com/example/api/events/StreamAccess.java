package com.example.api.events;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.stereotype.Component;

/** Sign-in plugs in here. Without it every caller counts as one, so this limits the streams of the whole server. */
@Component
class StreamAccess {

    Subscriber of(HttpServletRequest request) {
        return new Subscriber("", 100, () -> true);
    }
}
