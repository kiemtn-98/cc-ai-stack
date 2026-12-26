package com.example.api.security;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Collections;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** What sign-in reads from a request. Caddy or the load balancer stands in front of the API. */
final class Requests {

    static final String ACCESS_COOKIE = "access_token";
    static final String REFRESH_COOKIE = "refresh_token";

    private static final Pattern BEARER = Pattern.compile("Bearer +(\\S+)", Pattern.CASE_INSENSITIVE);

    private Requests() {}

    /** The last hop is the one the proxy wrote; anything before it comes from the caller and can be made up. */
    private static String lastHop(HttpServletRequest request, String header) {
        String joined = String.join(",", Collections.list(request.getHeaders(header)));
        return joined.substring(joined.lastIndexOf(',') + 1).strip();
    }

    static String clientAddress(HttpServletRequest request) {
        String forwarded = lastHop(request, "X-Forwarded-For");
        return forwarded.isEmpty() ? request.getRemoteAddr() : forwarded;
    }

    /** A server without a domain serves plain HTTP, where a "Secure" cookie would never come back. */
    static boolean overHttps(HttpServletRequest request) {
        return request.isSecure() || lastHop(request, "X-Forwarded-Proto").equals("https");
    }

    static String cookie(HttpServletRequest request, String name) {
        Cookie[] cookies = request.getCookies();
        if (cookies != null) {
            for (Cookie cookie : cookies) {
                if (cookie.getName().equals(name)) {
                    return cookie.getValue();
                }
            }
        }
        return null;
    }

    static String accessToken(HttpServletRequest request) {
        String authorization = request.getHeader("Authorization");
        Matcher bearer = BEARER.matcher(authorization == null ? "" : authorization);
        return bearer.matches() ? bearer.group(1) : cookie(request, ACCESS_COOKIE);
    }

    /** For apps without cookies: the tokens go in the body, and no cookie is read or written. */
    static boolean wantsTokens(HttpServletRequest request) {
        return "token".equals(request.getHeader("X-Auth-Mode"));
    }
}
