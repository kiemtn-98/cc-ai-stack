package com.example.api.errors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.AppenderBase;
import com.example.api.logging.JsonLogFormatter;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest
@AutoConfigureMockMvc
@Import(ErrorsAndLogsTest.Probe.class)
class ErrorsAndLogsTest {

    @ResponseStatus(HttpStatus.FORBIDDEN)
    static class Forbidden extends RuntimeException {}

    @TestConfiguration
    static class Probe {

        @RestController
        static class ProbeController {

            static volatile CountDownLatch together = new CountDownLatch(0);

            @GetMapping("/api/probe")
            String probe() throws InterruptedException {
                together.countDown();
                together.await(5, TimeUnit.SECONDS);
                LoggerFactory.getLogger("probe").info("working");
                return "ok";
            }

            @PostMapping("/api/probe")
            String echo(@RequestBody String body) {
                return body;
            }

            @GetMapping("/api/probe/boom")
            String boom() {
                throw new IllegalStateException("relation \"item\" does not exist");
            }

            @GetMapping("/api/probe/server-error")
            String serverError() {
                throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "the password is wrong");
            }

            @GetMapping("/api/probe/conflict")
            String conflict() {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "already there");
            }

            @GetMapping("/api/probe/forbidden")
            String forbidden() {
                throw new Forbidden();
            }
        }
    }

    @Autowired
    MockMvc mvc;

    @MockitoBean
    JdbcTemplate jdbc;

    /** The lines the containers would write. EnvironmentCheckTest covers that LOG_FORMAT=json picks the formatter. */
    private final List<String> written = new CopyOnWriteArrayList<>();

    private final AppenderBase<ILoggingEvent> appender = new AppenderBase<>() {
        private final JsonLogFormatter formatter = new JsonLogFormatter();

        @Override
        protected void append(ILoggingEvent event) {
            written.add(formatter.format(event));
        }
    };

    private final Logger root = (Logger) LoggerFactory.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME);

    @BeforeEach
    void capture() {
        appender.setContext(root.getLoggerContext());
        appender.start();
        root.addAppender(appender);
    }

    @AfterEach
    void release() {
        root.detachAppender(appender);
    }

    private List<String> lines(String containing) {
        return written.stream()
                .map(String::strip)
                .filter(line -> line.contains(containing))
                .toList();
    }

    @Test
    void answersInTheCommonFormat() throws Exception {
        mvc.perform(get("/api/nothing"))
                .andExpect(status().isNotFound())
                .andExpect(header().exists("X-Request-Id"))
                .andExpect(jsonPath("$.statusCode").value(404))
                .andExpect(jsonPath("$.message").value("Cannot GET /api/nothing"))
                .andExpect(jsonPath("$.error").value("Not Found"));
        mvc.perform(delete("/api/probe"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(header().exists("Allow"))
                .andExpect(jsonPath("$.statusCode").value(405))
                .andExpect(jsonPath("$.message").isString())
                .andExpect(jsonPath("$.error").value("Method Not Allowed"));
        mvc.perform(post("/api/probe").contentType(MediaType.APPLICATION_XML).content("<a/>"))
                .andExpect(status().isOk());
        mvc.perform(post("/api/items").contentType(MediaType.TEXT_PLAIN).content("x"))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.statusCode").value(415))
                .andExpect(jsonPath("$.error").value("Unsupported Media Type"));
        mvc.perform(get("/api/probe/conflict"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("already there"));
        mvc.perform(get("/api/probe/forbidden"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.statusCode").value(403));
    }

    @Test
    void formatsTheErrorsTheServerRaisesOutsideTheControllers() throws Exception {
        mvc.perform(get("/error").requestAttr("jakarta.servlet.error.status_code", 400))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.statusCode").value(400))
                .andExpect(jsonPath("$.message").value("Bad Request"));
        mvc.perform(get("/error"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.message").value("Internal server error"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"/api/probe/boom", "/api/probe/server-error"})
    void hidesTheCauseOfA500(String path) throws Exception {
        mvc.perform(get(path))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.statusCode").value(500))
                .andExpect(jsonPath("$.message").value("Internal server error"))
                .andExpect(jsonPath("$.error").value("Internal Server Error"));
    }

    @Test
    void logsA500OnceWithTheRequestIdAndTheStack() throws Exception {
        mvc.perform(get("/api/probe/boom").header("X-Request-Id", "trace-500"));
        assertThat(lines("\"level\":\"error\""))
                .singleElement()
                .satisfies(line -> assertThat(line)
                        .startsWith("{")
                        .endsWith("}")
                        .contains("\"requestId\":\"trace-500\"", "does not exist", "ErrorsAndLogsTest"));
    }

    @Test
    void putsTheRequestIdInTheHeaderAndInEveryLine() throws Exception {
        String id = mvc.perform(get("/api/probe")).andReturn().getResponse().getHeader("X-Request-Id");
        assertThat(id).matches("[A-Za-z0-9_-]{1,64}");
        assertThat(lines(id))
                .hasSize(2)
                .allSatisfy(line -> assertThat(line).contains("\"time\":\"", "\"level\":\"info\""))
                .last()
                .asString()
                .contains(
                        "\"msg\":\"request\"",
                        "\"method\":\"GET\"",
                        "\"path\":\"/api/probe\"",
                        "\"status\":200",
                        "\"ms\":");
    }

    @Test
    void keepsAWellFormedIdAndReplacesAnyOther() throws Exception {
        mvc.perform(get("/api/probe").header("X-Request-Id", "Abc_123-z"))
                .andExpect(header().string("X-Request-Id", "Abc_123-z"));
        for (String sent : List.of("", "x".repeat(65), "a b", "{\"level\":\"error\"}", "a\nb")) {
            String received = mvc.perform(get("/api/probe").header("X-Request-Id", sent))
                    .andReturn()
                    .getResponse()
                    .getHeader("X-Request-Id");
            assertThat(received).isNotEqualTo(sent).matches("[A-Za-z0-9_-]{1,64}");
        }
    }

    @Test
    void doesNotMixUpTheIdsOfRequestsThatRunTogether() {
        List<String> ids = List.of("first-id", "second-id", "third-id");
        ProbeHolder.hold(ids.size());
        ids.stream()
                .map(id -> CompletableFuture.runAsync(
                        () -> {
                            try {
                                mvc.perform(get("/api/probe").header("X-Request-Id", id));
                            } catch (Exception error) {
                                throw new IllegalStateException(error);
                            }
                        },
                        Thread::startVirtualThread))
                .toList()
                .forEach(CompletableFuture::join);
        for (String id : ids) {
            assertThat(lines(id)).hasSize(2);
        }
    }

    private static final class ProbeHolder {
        static void hold(int requests) {
            Probe.ProbeController.together = new CountDownLatch(requests);
        }
    }

    @Test
    void neverLogsTheQueryTheBodyCookiesOrTheAuthorization() throws Exception {
        mvc.perform(post("/api/probe?token=private-query")
                .header("Cookie", "session=private-cookie")
                .header("Authorization", "Bearer private-token")
                .contentType(MediaType.TEXT_PLAIN)
                .content("private-body"));
        assertThat(String.join("", written)).contains("\"path\":\"/api/probe\"").doesNotContain("private-");
    }

    @Test
    void logsTheHealthCheckOnlyWhenItFails() throws Exception {
        mvc.perform(get("/api/health").header("X-Request-Id", "health-up")).andExpect(status().isOk());
        assertThat(lines("health-up")).isEmpty();
        when(jdbc.queryForObject("SELECT 1", Integer.class)).thenThrow(new QueryTimeoutException("no answer"));
        mvc.perform(get("/api/health").header("X-Request-Id", "health-down"))
                .andExpect(status().isServiceUnavailable());
        assertThat(lines("health-down")).anySatisfy(line -> assertThat(line).contains("\"status\":503"));
    }
}
