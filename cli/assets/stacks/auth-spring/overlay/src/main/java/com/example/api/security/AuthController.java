package com.example.api.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Browsers get the tokens as cookies scripts cannot read; apps send "X-Auth-Mode: token" and get them in the body. */
@RestController
@RequestMapping("/api/auth")
@ConditionalOnWebApplication
class AuthController {

    private final AuthService auth;

    AuthController(AuthService auth) {
        this.auth = auth;
    }

    @PostMapping("/register")
    ResponseEntity<Object> register(
            @Valid @RequestBody Credentials body, HttpServletRequest request, HttpServletResponse response) {
        return signedIn(auth.register(body.email(), body.password()), HttpStatus.CREATED, request, response);
    }

    @PostMapping("/login")
    ResponseEntity<Object> login(
            @Valid @RequestBody Credentials body, HttpServletRequest request, HttpServletResponse response) {
        var signedIn = auth.login(body.email(), body.password(), Requests.clientAddress(request));
        return signedIn(signedIn, HttpStatus.OK, request, response);
    }

    @PostMapping("/refresh")
    ResponseEntity<Object> refresh(
            @Valid @RequestBody(required = false) RefreshBody body,
            HttpServletRequest request,
            HttpServletResponse response) {
        AuthService.Pair tokens = auth.refresh(refreshToken(request, body));
        if (Requests.wantsTokens(request)) {
            return ResponseEntity.ok(tokens);
        }
        setCookies(request, response, tokens);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/logout")
    ResponseEntity<Object> logout(
            @Valid @RequestBody(required = false) RefreshBody body,
            HttpServletRequest request,
            HttpServletResponse response) {
        auth.logout(refreshToken(request, body));
        if (!Requests.wantsTokens(request)) {
            addCookie(request, response, Requests.ACCESS_COOKIE, "", Duration.ZERO, "Lax", "/api");
            addCookie(request, response, Requests.REFRESH_COOKIE, "", Duration.ZERO, "Strict", "/api/auth");
        }
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/me")
    AuthService.Account me(@AuthenticationPrincipal AuthService.Account account) {
        return account;
    }

    /** The token of the body for an app, of the cookie for a browser: never one for the other. */
    private static String refreshToken(HttpServletRequest request, RefreshBody body) {
        if (Requests.wantsTokens(request)) {
            return body == null ? null : body.refreshToken();
        }
        return Requests.cookie(request, Requests.REFRESH_COOKIE);
    }

    private static ResponseEntity<Object> signedIn(
            AuthService.SignedIn signedIn,
            HttpStatus status,
            HttpServletRequest request,
            HttpServletResponse response) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("id", signedIn.account().id());
        body.put("email", signedIn.account().email());
        if (Requests.wantsTokens(request)) {
            body.put("accessToken", signedIn.tokens().accessToken());
            body.put("refreshToken", signedIn.tokens().refreshToken());
        } else {
            setCookies(request, response, signedIn.tokens());
        }
        return ResponseEntity.status(status).body(body);
    }

    private static void setCookies(HttpServletRequest request, HttpServletResponse response, AuthService.Pair tokens) {
        // "Lax" lets a link to the app arrive signed in. The refresh token only ever goes to the auth routes.
        addCookie(request, response, Requests.ACCESS_COOKIE, tokens.accessToken(), Tokens.ACCESS_LIFE, "Lax", "/api");
        addCookie(
                request,
                response,
                Requests.REFRESH_COOKIE,
                tokens.refreshToken(),
                Tokens.REFRESH_LIFE,
                "Strict",
                "/api/auth");
    }

    private static void addCookie(
            HttpServletRequest request,
            HttpServletResponse response,
            String name,
            String value,
            Duration life,
            String sameSite,
            String path) {
        var cookie = ResponseCookie.from(name, value)
                .httpOnly(true)
                .secure(Requests.overHttps(request))
                .sameSite(sameSite)
                .path(path)
                .maxAge(life)
                .build();
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
    }
}
