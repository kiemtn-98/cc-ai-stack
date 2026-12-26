package com.example.api.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.HandlerExceptionResolver;

/** Refuses writes that are not JSON, and says who a request is signed in as. */
class AccessFilter extends OncePerRequestFilter {

    private static final Set<String> READS = Set.of("GET", "HEAD", "OPTIONS");
    /** The content types a browser sends to another site without asking it first. */
    private static final Pattern FORM_TYPE = Pattern.compile(
            "\\s*(application/x-www-form-urlencoded|multipart/form-data|text/plain)\\s*(;.*)?",
            Pattern.CASE_INSENSITIVE);

    private final AuthService auth;
    private final HandlerExceptionResolver errors;

    private final RequestMatcher open;

    AccessFilter(AuthService auth, HandlerExceptionResolver errors, RequestMatcher open) {
        this.auth = auth;
        this.errors = errors;
        this.open = open;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        // Against forged requests, next to "SameSite": what a form on another site can send is refused.
        String type = request.getContentType();
        if (!READS.contains(request.getMethod())
                && type != null
                && FORM_TYPE.matcher(type).matches()) {
            errors.resolveException(
                    request,
                    response,
                    null,
                    new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "Send application/json"));
            return;
        }
        // Open routes do not look the account up: they have to answer while the database is down.
        if (!open.matches(request)) {
            try {
                auth.userOf(Requests.accessToken(request))
                        .ifPresent(user -> SecurityContextHolder.getContext()
                                .setAuthentication(
                                        UsernamePasswordAuthenticationToken.authenticated(user, null, List.of())));
            } catch (RuntimeException error) {
                // A filter is outside the exception handler, which answers in the usual shape and reports it.
                errors.resolveException(request, response, null, error);
                return;
            }
        }
        chain.doFilter(request, response);
    }
}
