package com.example.api.security;

import jakarta.validation.constraints.Size;
import tools.jackson.databind.annotation.JsonDeserialize;

/** Only read from apps without cookies; a browser sends the cookie. */
record RefreshBody(
        @Size(max = 200) @JsonDeserialize(using = StrictText.class)
        String refreshToken) {

    @Override
    public String toString() {
        return "RefreshBody";
    }
}
