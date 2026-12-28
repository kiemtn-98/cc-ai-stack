package com.example.api.files;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import jakarta.servlet.http.Cookie;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/** Against the real database: the lock of the limit is one of PostgreSQL. */
@SpringBootTest(properties = {"JWT_SECRET=e2e-tests-only-secret-0123456789abcdef", "FILES_QUOTA_BYTES=1500"})
@AutoConfigureMockMvc
@ActiveProfiles("e2e")
class FilesIT {

    @Autowired
    MockMvc mvc;

    @DynamicPropertySource
    static void folder(DynamicPropertyRegistry registry) throws IOException {
        Path dir = Files.createTempDirectory("files-it");
        registry.add("FILES_DIR", dir::toString);
    }

    private Cookie[] register() throws Exception {
        String account =
                "{\"email\":\"files-" + UUID.randomUUID() + "@example.test\",\"password\":\"e2e-password-1234\"}";
        return mvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(account))
                .andReturn()
                .getResponse()
                .getCookies();
    }

    @Test
    void st01And06StoresAndKeepsTheLimit() throws Exception {
        Cookie[] cookies = register();
        byte[] pdf = ("%PDF-1.7" + ".".repeat(892)).getBytes(StandardCharsets.UTF_8);
        var upload = post("/api/files?name=a.pdf")
                .cookie(cookies)
                .contentType("application/octet-stream")
                .content(pdf);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(
                    () -> mvc.perform(upload).andReturn().getResponse().getStatus());
            var second = pool.submit(
                    () -> mvc.perform(upload).andReturn().getResponse().getStatus());
            assertThat(java.util.List.of(first.get(), second.get())).containsExactlyInAnyOrder(201, 409);
        }
        String list = mvc.perform(get("/api/files").cookie(cookies))
                .andReturn()
                .getResponse()
                .getContentAsString();
        String id = list.split("\"id\":")[1].split(",")[0];
        // [ST-02] Another account sees nothing of it, and nobody without a sign-in.
        var other = register();
        for (var request : java.util.List.of(
                get("/api/files/" + id + "/content").cookie(other),
                delete("/api/files/" + id).cookie(other))) {
            assertThat(mvc.perform(request).andReturn().getResponse().getStatus())
                    .isEqualTo(404);
        }
        assertThat(mvc.perform(get("/api/files?limit=1").cookie(other))
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .isEqualTo("{\"items\":[],\"nextCursor\":null}");
        assertThat(mvc.perform(get("/api/files")).andReturn().getResponse().getStatus())
                .isEqualTo(401);
        var download = mvc.perform(get("/api/files/" + id + "/content").cookie(cookies))
                .andReturn()
                .getResponse();
        assertThat(download.getContentAsByteArray()).isEqualTo(pdf);
        assertThat(mvc.perform(delete("/api/files/" + id).cookie(cookies))
                        .andReturn()
                        .getResponse()
                        .getStatus())
                .isEqualTo(204);
    }
}
