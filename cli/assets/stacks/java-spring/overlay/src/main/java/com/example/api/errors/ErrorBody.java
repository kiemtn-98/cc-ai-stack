package com.example.api.errors;

import org.springframework.http.HttpStatus;

/** The body of every error. "message" is a string, or a list of strings for invalid input. */
record ErrorBody(int statusCode, Object message, String error) {

    static ErrorBody of(int status, Object message) {
        HttpStatus known = HttpStatus.resolve(status);
        String error = known == null ? "Error" : known.getReasonPhrase();
        // The cause of a 500 is logged, never sent.
        return new ErrorBody(
                status, status == 500 ? "Internal server error" : message == null ? error : message, error);
    }
}
