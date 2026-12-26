package com.example.api.security;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import java.util.List;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.MockMvcBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.web.context.RequestAttributeSecurityContextRepository;

/** Import it into a test of something else than sign-in: every request of its MockMvc is then signed in. */
@TestConfiguration
public class SignedIn {

    @Bean
    MockMvcBuilderCustomizer signedInRequests() {
        var account = new AuthService.Account(1, "tests@example.test");
        var context =
                new SecurityContextImpl(UsernamePasswordAuthenticationToken.authenticated(account, null, List.of()));
        return builder -> builder.defaultRequest(get("/").with(request -> {
            request.setAttribute(RequestAttributeSecurityContextRepository.DEFAULT_REQUEST_ATTR_NAME, context);
            return request;
        }));
    }
}
