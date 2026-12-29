package com.example.api.security;

import java.util.Arrays;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.HandlerExceptionResolver;

/** Every route needs a sign-in, unless it is listed here as open to anyone. */
@Configuration
@EnableWebSecurity
@ConditionalOnWebApplication
class SecurityConfig {

    private static final String[] PUBLIC = {
        "/api/health",
        "/api/auth/register",
        "/api/auth/login",
        "/api/auth/refresh",
        "/api/auth/logout",
        "/api/openapi.json/**",
        "/api/docs/**",
        "/api/swagger-ui/**",
        "/error"
    };

    @Bean
    SecurityFilterChain security(
            HttpSecurity http, AuthService auth, @Qualifier("handlerExceptionResolver") HandlerExceptionResolver errors)
            throws Exception {
        return http
                // No session and no form: "SameSite" cookies and the JSON-only rule of AccessFilter stand
                // against forged requests, which a CSRF token would otherwise do.
                .csrf(csrf -> csrf.disable())
                .cors(Customizer.withDefaults())
                .logout(logout -> logout.disable())
                .requestCache(cache -> cache.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(requests -> requests__SPRING_ASYNC_PERMIT__.requestMatchers(PUBLIC)
                        .permitAll()
                        .anyRequest()
                        .authenticated())
                // Through the exception handler, so the body is the one of every other error.
                .exceptionHandling(handling ->
                        handling.authenticationEntryPoint((request, response, error) -> errors.resolveException(
                                request,
                                response,
                                null,
                                new ResponseStatusException(
                                        org.springframework.http.HttpStatus.UNAUTHORIZED, "Sign in first"))))
                // Not a bean: Spring Boot would add it a second time, outside this chain.
                .addFilterBefore(
                        new AccessFilter(auth, errors, anyOf(PUBLIC)), UsernamePasswordAuthenticationFilter.class)
                .build();
    }

    private static RequestMatcher anyOf(String[] paths) {
        var matcher = PathPatternRequestMatcher.withDefaults();
        return new OrRequestMatcher(
                Arrays.stream(paths).<RequestMatcher>map(matcher::matcher).toList());
    }

    /** Accounts are signed in by AuthService. Without this Spring Boot makes one up and logs its password. */
    @Bean
    UserDetailsService noOtherAccounts() {
        return name -> {
            throw new UsernameNotFoundException("Sign in through /api/auth/login");
        };
    }
}
