package com.example.api.security;

import java.nio.charset.StandardCharsets;
import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;

/** A field has to be sent as a JSON string: Jackson would turn the number 5 into "5". */
class StrictText extends ValueDeserializer<String> {

    @Override
    public String deserialize(JsonParser parser, DeserializationContext context) {
        if (parser.currentToken() != JsonToken.VALUE_STRING) {
            return (String) context.handleUnexpectedToken(String.class, parser);
        }
        String text = parser.getString();
        // Half of a surrogate pair is no character: hashing it fails, and the database refuses it.
        if (!StandardCharsets.UTF_8.newEncoder().canEncode(text)) {
            // Not with the value in the message: it may be a password.
            return context.reportInputMismatch(String.class, "must be text");
        }
        return text;
    }
}
