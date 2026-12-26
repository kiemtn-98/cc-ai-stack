package com.example.api;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** Runs the whole application against the test database (DATABASE_URL_TEST) with "pnpm test:e2e". */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("e2e")
class ApiIT {

    @Autowired
    MockMvc mvc;

    // Signed in for every test of the resources; AuthIT covers who is not.
    private jakarta.servlet.http.Cookie[] cookies;

    @BeforeEach
    void signIn() throws Exception {
        String account = "{\"email\":\"items-" + java.util.UUID.randomUUID()
                + "@example.test\",\"password\":\"e2e-password-1234\"}";
        cookies = mvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(account))
                .andReturn()
                .getResponse()
                .getCookies();
    }

    @Autowired
    JdbcTemplate jdbc;

    @BeforeEach
    void emptyTheTable() {
        jdbc.execute("TRUNCATE item");
    }

    private void create(String json) throws Exception {
        mvc.perform(post("/api/items")
                .cookie(cookies)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json));
    }

    @Test
    void reportsTheDatabaseUp() throws Exception {
        mvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"status\":\"ok\",\"database\":\"up\"}", true));
    }

    @Test
    void createsAndListsAnItem() throws Exception {
        mvc.perform(post("/api/items")
                        .cookie(cookies)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"  first  \"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title").value("first"));
        String created = jdbc.queryForObject("SELECT title FROM item", String.class);
        org.assertj.core.api.Assertions.assertThat(created).isEqualTo("first");

        mvc.perform(get("/api/items").cookie(cookies))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].title").value("first"))
                // ISO 8601 with a time zone, and the time is now.
                .andExpect(jsonPath("$.items[0].createdAt")
                        .value(org.hamcrest.Matchers.matchesPattern(".*(Z|[+-]\\d\\d:\\d\\d)$")))
                .andExpect(result -> {
                    String body = result.getResponse().getContentAsString();
                    String stamp = body.replaceAll(".*\"createdAt\":\"([^\"]+)\".*", "$1");
                    org.assertj.core.api.Assertions.assertThat(
                                    java.time.Duration.between(Instant.parse(stamp), Instant.now()))
                            .isLessThan(java.time.Duration.ofMinutes(1));
                });
    }

    @Test
    void rejectsInvalidInputWith400AndStoresNothing() throws Exception {
        String[] bodies = {
            "{}",
            "{\"title\":\"   \"}",
            "{\"title\":5}",
            "{\"title\":false}",
            "{\"title\":null}",
            "{\"title\":\"" + "x".repeat(201) + "\"}",
            "{\"title\":\"a\\u0000b\"}",
            "{oops"
        };
        for (String body : bodies) {
            mvc.perform(post("/api/items")
                            .cookie(cookies)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(body))
                    .andExpect(status().isBadRequest());
        }
        org.assertj.core.api.Assertions.assertThat(jdbc.queryForObject("SELECT count(*) FROM item", Integer.class))
                .isZero();
    }

    @Test
    void servesTheOpenApiDocument() throws Exception {
        mvc.perform(get("/api/openapi.json"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paths['/api/items']").exists())
                .andExpect(
                        jsonPath("$.paths['/api/items'].post.responses['422']").doesNotExist());
    }

    @Test
    void pg02WalksEveryPageAlsoWhileItemsAreAdded() throws Exception {
        for (int i = 1; i <= 5; i++) {
            create("{\"title\":\"" + i + "\"}");
        }
        var seen = new java.util.ArrayList<String>();
        String cursor = null;
        do {
            var request = get("/api/items").cookie(cookies).param("limit", "2");
            if (cursor != null) {
                request.param("cursor", cursor);
            }
            String body = mvc.perform(request).andReturn().getResponse().getContentAsString();
            seen.addAll(com.jayway.jsonpath.JsonPath.read(body, "$.items[*].title"));
            cursor = com.jayway.jsonpath.JsonPath.read(body, "$.nextCursor");
            create("{\"title\":\"late\"}");
        } while (cursor != null);
        org.assertj.core.api.Assertions.assertThat(seen).containsExactly("5", "4", "3", "2", "1");
    }
}
