package com.example.api.security;

import com.nimbusds.jwt.JWTParser;
import jakarta.servlet.http.HttpServletRequest;
import java.text.ParseException;
import java.time.Instant;
import java.util.Date;

/**
 * Until when the sign-in of a long-lived request holds. Only for a signed-in request: AccessFilter has checked the
 * token, so it is read here without checking it again.
 */
public final class StreamExpiry {

    private StreamExpiry() {}

    public static Instant of(HttpServletRequest request) {
        try {
            String token = Requests.accessToken(request);
            Date expires = token == null
                    ? null
                    : JWTParser.parse(token).getJWTClaimsSet().getExpirationTime();
            return expires == null ? Instant.EPOCH : expires.toInstant();
        } catch (ParseException error) {
            return Instant.EPOCH;
        }
    }
}
