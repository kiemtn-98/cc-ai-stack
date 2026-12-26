package com.example.api.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** The promises of sign-in that need PostgreSQL: its locks and its unique index. */
@SpringBootTest(properties = "JWT_SECRET=e2e-tests-only-secret-0123456789abcdef")
@AutoConfigureMockMvc
@ActiveProfiles("e2e")
class AuthIT {

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcTemplate jdbc;

    @MockitoSpyBean
    Tokens tokens;

    private static final String EMAIL = "auth-%s@example.test";

    private static String account(String email) {
        return "{\"email\":\"" + email + "\",\"password\":\"e2e-password-1234\"}";
    }

    private static MockHttpServletRequestBuilder refresh(Cookie[] cookies) {
        return post("/api/auth/refresh").cookie(cookies);
    }

    private Cookie[] register(String email) throws Exception {
        var request = post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(account(email));
        var response = mvc.perform(request).andReturn().getResponse();
        assertThat(response.getStatus()).isEqualTo(201);
        return response.getCookies();
    }

    private int status(MockHttpServletRequestBuilder request) throws Exception {
        return mvc.perform(request).andReturn().getResponse().getStatus();
    }

    private int alive(String email) {
        return jdbc.queryForObject(
                "SELECT count(*) FROM refresh_tokens t JOIN users u ON u.id = t.user_id"
                        + " WHERE u.email = ? AND t.revoked_at IS NULL",
                Integer.class,
                email);
    }

    @Test
    void needsASignInForTheItemsAndNotForTheHealthCheck() throws Exception {
        assertThat(status(get("/api/items"))).isEqualTo(401);
        assertThat(status(get("/api/health"))).isEqualTo(200);
    }

    @Test
    void createsOneAccountForTwoRequestsAtOnce() throws Exception {
        String email = EMAIL.formatted(UUID.randomUUID());
        try (var pool = Executors.newFixedThreadPool(2)) {
            var request = post("/api/auth/register")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(account(email));
            var first = pool.submit(() -> status(request));
            var second = pool.submit(() -> status(request));
            assertThat(List.of(first.get(), second.get())).containsExactlyInAnyOrder(201, 409);
        }
        assertThat(alive(email)).isEqualTo(1);
    }

    @Test
    void cApi18OneOfTwoRefreshesAtOnceWins() throws Exception {
        String email = EMAIL.formatted(UUID.randomUUID());
        Cookie[] cookies = register(email);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(() -> status(refresh(cookies)));
            var second = pool.submit(() -> status(refresh(cookies)));
            assertThat(List.of(first.get(), second.get())).containsExactlyInAnyOrder(204, 401);
        }
        assertThat(alive(email)).isZero();
    }

    // The session ends while a refresh of it has revoked the old token and not yet stored the new one.
    @ParameterizedTest
    @ValueSource(strings = {"a logout", "a used token"})
    void cApi0911EndingASessionDuringARefreshLeavesNoToken(String how) throws Exception {
        String email = EMAIL.formatted(UUID.randomUUID());
        Cookie[] first = register(email);
        Cookie[] second = mvc.perform(refresh(first)).andReturn().getResponse().getCookies();
        var reached = new CountDownLatch(1);
        doAnswer(call -> {
                    reached.countDown();
                    Thread.sleep(500);
                    return call.callRealMethod();
                })
                .when(tokens)
                .access(anyLong());
        try (var pool = Executors.newFixedThreadPool(2)) {
            var refreshing = pool.submit(() -> status(refresh(second)));
            assertThat(reached.await(5, TimeUnit.SECONDS)).isTrue();
            var ending = pool.submit(() ->
                    status(how.equals("a logout") ? post("/api/auth/logout").cookie(second) : refresh(first)));
            refreshing.get();
            ending.get();
        }
        assertThat(alive(email)).isZero();
    }
}
