package com.example.api.events;

import com.example.api.security.SignedInAccount;
import com.example.api.security.StreamExpiry;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

/** The stream of an account. It ends when the token it was opened with does; the client renews it and connects again. */
@Component
class StreamAccess {

    Subscriber of(HttpServletRequest request) {
        var account = (SignedInAccount)
                SecurityContextHolder.getContext().getAuthentication().getPrincipal();
        Instant expires = StreamExpiry.of(request);
        return new Subscriber(
                Long.toString(account.id()), 5, () -> Instant.now().isBefore(expires));
    }
}
