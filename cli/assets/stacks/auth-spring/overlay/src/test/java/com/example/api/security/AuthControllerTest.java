package com.example.api.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.MACSigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.PlainJWT;
import com.nimbusds.jwt.SignedJWT;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.Semaphore;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.runner.WebApplicationContextRunner;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import tools.jackson.databind.ObjectMapper;

/** The routes and the filter over tables in memory; AuthIT runs the same promises on PostgreSQL. */
@WebMvcTest(AuthController.class)
@Import({SecurityConfig.class, AuthService.class, Tokens.class, LoginLimit.class})
@TestPropertySource(properties = {"JWT_SECRET=" + AuthControllerTest.SECRET, "AUTH_REGISTRATION="})
@ExtendWith(OutputCaptureExtension.class)
class AuthControllerTest {

    static final String SECRET = "unit-tests-only-secret-0123456789abcdef";
    private static final String PASSWORD = "long-enough";

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    @Autowired
    LoginLimit limit;

    @Autowired
    AuthService service;

    @MockitoBean
    UserRepository users;

    @MockitoBean
    RefreshTokenRepository refreshTokens;

    @MockitoBean
    PlatformTransactionManager transactions;

    private final List<User> accounts = new ArrayList<>();
    private final List<RefreshToken> stored = new ArrayList<>();

    @BeforeEach
    void tablesInMemory() {
        ReflectionTestUtils.setField(service, "closed", false);
        ReflectionTestUtils.setField(limit, "entries", new java.util.LinkedHashMap<>());
        when(users.saveAndFlush(any())).thenAnswer(call -> {
            User user = call.getArgument(0);
            if (accounts.stream().anyMatch(other -> other.getEmail().equals(user.getEmail()))) {
                throw new DataIntegrityViolationException("unique");
            }
            ReflectionTestUtils.setField(user, "id", accounts.size() + 1L);
            accounts.add(user);
            return user;
        });
        when(users.findByEmail(anyString()))
                .thenAnswer(call -> accounts.stream()
                        .filter(user -> user.getEmail().equals(call.getArgument(0)))
                        .findFirst());
        when(users.findById(anyLong()))
                .thenAnswer(call -> accounts.stream()
                        .filter(user -> user.getId().equals(call.getArgument(0)))
                        .findFirst());
        when(refreshTokens.save(any())).thenAnswer(call -> {
            RefreshToken token = call.getArgument(0);
            ReflectionTestUtils.setField(token, "id", stored.size() + 1L);
            stored.add(token);
            return token;
        });
        when(refreshTokens.findByTokenHash(anyString()))
                .thenAnswer(call -> stored.stream()
                        .filter(token -> token.getTokenHash().equals(call.getArgument(0)))
                        .findFirst());
        when(refreshTokens.use(anyLong(), any())).thenAnswer(call -> {
            RefreshToken token = stored.get((int) (long) call.getArgument(0) - 1);
            Instant now = call.getArgument(1);
            if (token.getRevokedAt() != null || !token.getExpiresAt().isAfter(now)) {
                return 0;
            }
            ReflectionTestUtils.setField(token, "revokedAt", now);
            return 1;
        });
        org.mockito.Mockito.doAnswer(call -> {
                    stored.stream()
                            .filter(token -> token.getFamilyId().equals(call.getArgument(0)))
                            .forEach(token -> ReflectionTestUtils.setField(token, "revokedAt", call.getArgument(1)));
                    return null;
                })
                .when(refreshTokens)
                .revokeFamily(anyString(), any());
    }

    private static MockHttpServletRequestBuilder send(String path, Object body) {
        var request = post("/api/auth/" + path);
        return body == null
                ? request
                : request.contentType(MediaType.APPLICATION_JSON).content((String) body);
    }

    private static String account(String email, String password) {
        return "{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}";
    }

    private static final String ACCOUNT = account("a@example.test", PASSWORD);

    private MvcResult answer(MockHttpServletRequestBuilder request) throws Exception {
        return mvc.perform(request).andReturn();
    }

    private int status(MockHttpServletRequestBuilder request) throws Exception {
        return answer(request).getResponse().getStatus();
    }

    private Cookie[] register() throws Exception {
        var result = answer(send("register", ACCOUNT));
        assertThat(result.getResponse().getStatus()).isEqualTo(201);
        return result.getResponse().getCookies();
    }

    private static List<String> setCookies(MvcResult result) {
        return result.getResponse().getHeaders("Set-Cookie");
    }

    @Test
    void cApi01CreatesAnAccountAndSetsTheTwoCookies() throws Exception {
        var result = answer(send("register", ACCOUNT));
        assertThat(result.getResponse().getStatus()).isEqualTo(201);
        assertThat(result.getResponse().getContentAsString()).isEqualTo("{\"id\":1,\"email\":\"a@example.test\"}");
        var cookies = setCookies(result);
        assertThat(cookies.get(0))
                .startsWith("access_token=")
                .contains("HttpOnly", "Max-Age=900", "Path=/api;", "SameSite=Lax")
                .doesNotContain("Secure");
        assertThat(cookies.get(1))
                .startsWith("refresh_token=")
                .contains("HttpOnly", "Path=/api/auth;", "SameSite=Strict");
    }

    @Test
    void cApi20MarksTheCookiesSecureOverHttps() throws Exception {
        var result = answer(send("register", ACCOUNT).header("X-Forwarded-Proto", "https"));
        assertThat(setCookies(result)).hasSize(2).allMatch(cookie -> cookie.contains("Secure"));
    }

    @Test
    void cApi02KeepsOneAccountPerAddress() throws Exception {
        register();
        assertThat(status(send("register", account("  A@Example.TEST ", PASSWORD))))
                .isEqualTo(409);
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{\"email\":\"nonsense\",\"password\":\"long-enough\"}",
                "{\"email\":\"a\\u0000@example.test\",\"password\":\"long-enough\"}",
                "{\"email\":\"a@example.test\",\"password\":\"short\"}",
                "{\"email\":\"a@example.test\",\"password\":12345678}",
                // Half of a surrogate pair is no character: neither UTF-8 nor the database takes it.
                "{\"email\":\"a@example.test\",\"password\":\"\\ud800abcdefgh\"}",
                "{\"email\":\"a\\udc00@example.test\",\"password\":\"long-enough\"}",
                "{\"email\":\"a@example.test\"}",
                "not json",
                ""
            })
    void cApi03RefusesAWrongAccount(String body) throws Exception {
        assertThat(status(send("register", body))).isEqualTo(400);
        assertThat(status(send("register", account("a@example.test", "x".repeat(129)))))
                .isEqualTo(400);
        assertThat(accounts).isEmpty();
    }

    @Test
    void cApi03TakesJsonOnly() throws Exception {
        var form = post("/api/auth/register")
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .content("email=a@example.test&password=long-enough");
        assertThat(status(form)).isEqualTo(415);
        var resource = post("/api/items")
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .content("title=x");
        assertThat(status(resource)).isEqualTo(415);
        assertThat(accounts).isEmpty();
    }

    @Test
    void cApi05DoesNotSayWhichAccountsExist() throws Exception {
        register();
        var wrong = answer(send("login", account("a@example.test", "not-this-one")));
        var unknown = answer(send("login", account("b@example.test", PASSWORD)));
        assertThat(wrong.getResponse().getStatus()).isEqualTo(401);
        assertThat(unknown.getResponse().getStatus()).isEqualTo(401);
        assertThat(unknown.getResponse().getContentAsString())
                .isEqualTo(wrong.getResponse().getContentAsString())
                .isEqualTo("{\"statusCode\":401,\"message\":\"Invalid email or password\",\"error\":\"Unauthorized\"}");
        assertThat(status(send("login", ACCOUNT))).isEqualTo(200);
    }

    private static String signed(String secret, String issuer, String subject, Date expires) throws JOSEException {
        var claims = new JWTClaimsSet.Builder().issuer(issuer).subject(subject).expirationTime(expires);
        var token = new SignedJWT(new JWSHeader(JWSAlgorithm.HS256), claims.build());
        token.sign(new MACSigner(secret.getBytes(StandardCharsets.UTF_8)));
        return token.serialize();
    }

    private int me(String token) throws Exception {
        return status(get("/api/auth/me").cookie(new Cookie("access_token", token)));
    }

    @Test
    void cApi0607LetsOnlyAValidAccessTokenThrough() throws Exception {
        Cookie[] cookies = register();
        var signedIn = answer(get("/api/auth/me").cookie(cookies));
        assertThat(signedIn.getResponse().getContentAsString()).isEqualTo("{\"id\":1,\"email\":\"a@example.test\"}");
        Date soon = Date.from(Instant.now().plusSeconds(60));
        assertThat(me(signed(SECRET, "__PROJECT_NAME__", "1", soon))).isEqualTo(200);
        String unsigned = new PlainJWT(new JWTClaimsSet.Builder()
                        .issuer("__PROJECT_NAME__")
                        .subject("1")
                        .expirationTime(soon)
                        .build())
                .serialize();
        var bad = List.of(
                "",
                "nonsense",
                unsigned,
                signed("y".repeat(32), "__PROJECT_NAME__", "1", soon),
                signed(SECRET, "__PROJECT_NAME__", "1", Date.from(Instant.now().minusSeconds(1))),
                signed(SECRET, "__PROJECT_NAME__", "1", null),
                signed(SECRET, "other", "1", soon),
                signed(SECRET, "__PROJECT_NAME__", "999", soon),
                signed(SECRET, "__PROJECT_NAME__", "x", soon));
        for (String token : bad) {
            assertThat(me(token)).as(token).isEqualTo(401);
        }
        assertThat(status(get("/api/items"))).isEqualTo(401);
    }

    @Test
    void cApi0809ARefreshTokenWorksOnce() throws Exception {
        Cookie[] first = register();
        var renewed = answer(send("refresh", null).cookie(first));
        assertThat(renewed.getResponse().getStatus()).isEqualTo(204);
        Cookie[] second = renewed.getResponse().getCookies();
        assertThat(status(send("refresh", null).cookie(first))).isEqualTo(401);
        // A second use ends the session: the newest token is gone too.
        assertThat(status(send("refresh", null).cookie(second))).isEqualTo(401);
    }

    @Test
    void cApi10RefusesAnExpiredOrUnknownRefreshToken() throws Exception {
        Cookie[] cookies = register();
        ReflectionTestUtils.setField(stored.get(0), "expiresAt", Instant.EPOCH);
        assertThat(status(send("refresh", null).cookie(cookies))).isEqualTo(401);
        assertThat(status(send("refresh", null).cookie(new Cookie("refresh_token", "unknown"))))
                .isEqualTo(401);
        assertThat(status(send("refresh", null))).isEqualTo(401);
    }

    @Test
    void cApi11EndsTheSessionOnLogoutAlsoWithoutOne() throws Exception {
        Cookie[] cookies = register();
        var result = answer(send("logout", null).cookie(cookies));
        assertThat(result.getResponse().getStatus()).isEqualTo(204);
        assertThat(setCookies(result)).hasSize(2).allMatch(cookie -> cookie.contains("Max-Age=0"));
        assertThat(status(send("refresh", null).cookie(cookies))).isEqualTo(401);
        assertThat(status(send("logout", null))).isEqualTo(204);
    }

    @Test
    void cApi1219LimitsTheAttemptsOfOneAddressOnOneEmail() throws Exception {
        register();
        String wrong = account("a@example.test", "not-this-one");
        // What the caller puts in front of the address of the proxy changes nothing.
        for (int i = 0; i < LoginLimit.ATTEMPTS; i++) {
            var guess = send("login", wrong).header("X-Forwarded-For", "10.0.0." + i + ", 192.0.2.1");
            assertThat(status(guess)).isEqualTo(401);
        }
        assertThat(status(send("login", wrong).header("X-Forwarded-For", "192.0.2.1")))
                .isEqualTo(429);
        assertThat(status(send("login", wrong).header("X-Forwarded-For", "192.0.2.2")))
                .isEqualTo(401);
    }

    private static MockHttpServletRequestBuilder app(String path, String body) {
        return send(path, body).header("X-Auth-Mode", "token");
    }

    @Test
    void cApi1421GivesAnAppItsTokensAndNoCookie() throws Exception {
        var registered = answer(app("register", ACCOUNT));
        assertThat(setCookies(registered)).isEmpty();
        var body = json.readTree(registered.getResponse().getContentAsString());
        var bearer = get("/api/auth/me")
                .header("Authorization", "Bearer " + body.get("accessToken").asString());
        assertThat(status(bearer)).isEqualTo(200);
        String first = "{\"refreshToken\":\"" + body.get("refreshToken").asString() + "\"}";
        var renewed = answer(app("refresh", first));
        assertThat(renewed.getResponse().getStatus()).isEqualTo(200);
        assertThat(setCookies(renewed)).isEmpty();
        var latest = json.readTree(renewed.getResponse().getContentAsString());
        String second = "{\"refreshToken\":\"" + latest.get("refreshToken").asString() + "\"}";
        assertThat(status(app("logout", second))).isEqualTo(204);
        assertThat(status(app("refresh", second))).isEqualTo(401);
    }

    @Test
    void cApi21NeverTurnsTheCookieIntoTokensInTheBody() throws Exception {
        Cookie[] cookies = register();
        assertThat(status(app("refresh", null).cookie(cookies))).isEqualTo(401);
    }

    @Test
    void cApi17CanRefuseNewAccounts() throws Exception {
        ReflectionTestUtils.setField(service, "closed", true);
        var refused = answer(send("register", ACCOUNT)).getResponse();
        assertThat(refused.getStatus()).isEqualTo(403);
        assertThat(refused.getContentAsString())
                .isEqualTo(
                        "{\"statusCode\":403,\"message\":\"Creating accounts is turned off\",\"error\":\"Forbidden\"}");
        assertThat(accounts).isEmpty();
    }

    @Test
    void cApi161722StoresAndLogsNoSecretAndAnswersInOneShape(CapturedOutput output) throws Exception {
        Cookie[] cookies = register();
        assertThat(accounts.get(0).getPasswordHash()).startsWith("$argon2id$").doesNotContain(PASSWORD);
        assertThat(stored.get(0).getTokenHash()).isEqualTo(Tokens.hash(cookies[1].getValue()));
        var conflict = answer(send("register", ACCOUNT));
        status(send("login", account("a@example.test", "not-this-one")));
        status(send("refresh", null).cookie(cookies));
        var reused = answer(send("refresh", null).cookie(cookies));
        for (var result : List.of(conflict, reused)) {
            var body = json.readTree(result.getResponse().getContentAsString());
            assertThat(body.has("statusCode") && body.has("message") && body.has("error"))
                    .isTrue();
            assertThat(result.getResponse().getHeader("X-Request-Id")).isNotBlank();
        }
        assertThat(output)
                .contains("Sign-in refused")
                .doesNotContain(
                        "a@example.test", PASSWORD, "not-this-one", cookies[0].getValue(), cookies[1].getValue());
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "secret-pass"})
    void cApi15DoesNotStartWithAShortSecret(String secret) {
        assertThatThrownBy(() -> new Tokens(secret))
                .hasMessageContaining("JWT_SECRET")
                .message()
                .doesNotContain("secret-pass");
    }

    @Test
    void refusesAWrongRegistrationSetting() {
        assertThatThrownBy(() -> new AuthService(users, refreshTokens, new Tokens(SECRET), limit, transactions, "no"))
                .hasMessageContaining("AUTH_REGISTRATION");
    }

    @Test
    void theCountOfAttemptsStartsAgainAndStaysSmall() {
        LoginLimit counts = new LoginLimit();
        for (int i = 0; i < LoginLimit.ATTEMPTS; i++) {
            counts.attempt("a", 0);
        }
        assertThatThrownBy(() -> counts.attempt("a", 1)).hasMessageContaining("429");
        counts.attempt("a", LoginLimit.WINDOW_MS);
        for (int i = 0; i < LoginLimit.MAX_KEYS + 50; i++) {
            counts.attempt("key " + i, i < 100 ? 0 : LoginLimit.WINDOW_MS + 1);
        }
        assertThat(counts.size()).isLessThanOrEqualTo(LoginLimit.MAX_KEYS);
        assertThat(Base64.getUrlDecoder().decode(new Tokens(SECRET).newRefreshToken()))
                .hasSize(32);
        assertThat(Optional.of(service.userOf(null))).contains(Optional.empty());
    }

    @Test
    void aDatabaseThatIsDownDoesNotBreakTheOpenRoutes() throws Exception {
        Cookie[] cookies = register();
        when(users.findById(anyLong())).thenThrow(new DataAccessResourceFailureException("down"));
        // No controller of this test answers it: what matters is that the filter lets it through.
        assertThat(status(get("/api/health").cookie(cookies))).isEqualTo(404);
        assertThat(status(send("logout", null).cookie(cookies))).isEqualTo(204);
        var me = answer(get("/api/auth/me").cookie(cookies)).getResponse();
        assertThat(me.getStatus()).isEqualTo(500);
        assertThat(me.getContentAsString()).contains("\"statusCode\":500").doesNotContain("down");
    }

    @Test
    void cApi15TheContextDoesNotStartWithoutASecret() {
        new WebApplicationContextRunner()
                .withUserConfiguration(Tokens.class)
                .withPropertyValues("JWT_SECRET=")
                .run(context -> assertThat(context)
                        .getFailure()
                        .hasRootCauseMessage("JWT_SECRET must be set to at least 32 bytes (see .env.example)"));
    }

    @Test
    void hashesAFewPasswordsAtATime() throws Exception {
        var slots = (Semaphore) ReflectionTestUtils.getField(service, "hashing");
        slots.acquire(AuthService.HASHES_AT_ONCE);
        var waiting = new Thread(() -> service.register("slow@example.test", PASSWORD));
        try {
            waiting.start();
            waiting.join(500);
            assertThat(waiting.isAlive()).isTrue();
        } finally {
            slots.release(AuthService.HASHES_AT_ONCE);
        }
        waiting.join(5000);
        assertThat(waiting.isAlive()).isFalse();
    }
}
