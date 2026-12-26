package com.example.api.errors;

/** Sends an unexpected error to the monitoring tool. Empty until one is chosen (infra.observability). */
final class ErrorReporter {

    private ErrorReporter() {}

    static void report(Exception error) {}
}
