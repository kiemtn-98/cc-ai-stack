package com.example.api.events;

import java.util.function.BooleanSupplier;

/** Who holds a stream, how many they may hold, and whether they may keep it. */
record Subscriber(String account, int limit, BooleanSupplier valid) {}
