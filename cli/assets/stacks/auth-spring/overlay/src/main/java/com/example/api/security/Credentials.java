package com.example.api.security;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.Locale;
import tools.jackson.databind.annotation.JsonDeserialize;

record Credentials(
        @NotNull
        @Size(max = 254)
        @Pattern(regexp = "^[^@\\s\\x00]+@[^@\\s\\x00]+\\.[^@\\s\\x00]+$", message = "must be an email address")
        @JsonDeserialize(using = StrictText.class)
        String email,

        @NotNull @Size(min = 8, max = 128) @JsonDeserialize(using = StrictText.class)
        String password) {

    /** One account per address, however it is typed. */
    Credentials {
        email = email == null ? null : email.strip().toLowerCase(Locale.ROOT);
    }

    /** Never with the password, should it end up in a log. */
    @Override
    public String toString() {
        return "Credentials";
    }
}
