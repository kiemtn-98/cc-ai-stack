package com.example.api.security;

import static org.assertj.core.api.Assertions.assertThat;

import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.PlainJWT;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

class StreamExpiryTest {

    private static MockHttpServletRequest with(String token) {
        var request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer " + token);
        return request;
    }

    // [RT-14] A stream ends with the token it was opened with.
    @Test
    void readsUntilWhenTheTokenHolds() {
        Instant expires = Instant.now().plusSeconds(60).truncatedTo(ChronoUnit.SECONDS);
        var claims =
                new JWTClaimsSet.Builder().expirationTime(Date.from(expires)).build();
        assertThat(StreamExpiry.of(with(new PlainJWT(claims).serialize()))).isEqualTo(expires);
        assertThat(StreamExpiry.of(with(new PlainJWT(new JWTClaimsSet.Builder().build()).serialize())))
                .isEqualTo(Instant.EPOCH);
        assertThat(StreamExpiry.of(with("nothing"))).isEqualTo(Instant.EPOCH);
        assertThat(StreamExpiry.of(new MockHttpServletRequest())).isEqualTo(Instant.EPOCH);
    }
}
