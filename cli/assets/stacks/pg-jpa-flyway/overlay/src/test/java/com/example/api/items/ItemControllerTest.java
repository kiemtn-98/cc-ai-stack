package com.example.api.items;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.stream.LongStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.data.domain.Limit;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(ItemController.class)
class ItemControllerTest {

    @Autowired
    MockMvc mvc;

    @MockitoBean
    ItemRepository items;

    private static Item saved(long id, String title) {
        Item item = new Item(title);
        ReflectionTestUtils.setField(item, "id", id);
        return item;
    }

    private static String cursorOf(String text) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(text.getBytes(StandardCharsets.UTF_8));
    }

    @Test
    void listsTheNewestItemsFirst() throws Exception {
        when(items.findByIdLessThanOrderByIdDesc(Long.MAX_VALUE, Limit.of(21)))
                .thenReturn(List.of(saved(2, "second"), saved(1, "first")));
        mvc.perform(get("/api/items"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].title").value("second"))
                .andExpect(jsonPath("$.items[1].id").value(1))
                .andExpect(jsonPath("$.items[0].createdAt").value(org.hamcrest.Matchers.matchesPattern(".*Z$")))
                .andExpect(jsonPath("$.nextCursor").value(org.hamcrest.Matchers.nullValue()));
    }

    @ParameterizedTest
    @ValueSource(ints = {0, 1, 2})
    void pg01AnswersTheLastPageWithoutACursor(int count) throws Exception {
        when(items.findByIdLessThanOrderByIdDesc(Long.MAX_VALUE, Limit.of(3)))
                .thenReturn(LongStream.range(0, count)
                        .mapToObj(n -> saved(count - n, "item"))
                        .toList());
        mvc.perform(get("/api/items?limit=2"))
                .andExpect(jsonPath("$.items.length()").value(count))
                .andExpect(jsonPath("$.nextCursor").value(org.hamcrest.Matchers.nullValue()));
    }

    @Test
    void pg01LeavesTheExtraItemToTheNextPage() throws Exception {
        when(items.findByIdLessThanOrderByIdDesc(Long.MAX_VALUE, Limit.of(3)))
                .thenReturn(List.of(saved(3, "c"), saved(2, "b"), saved(1, "a")));
        mvc.perform(get("/api/items?limit=2"))
                .andExpect(jsonPath("$.items.length()").value(2))
                .andExpect(jsonPath("$.nextCursor").value(cursorOf("2")));
    }

    @Test
    void continuesAfterTheCursorWithAtMost100Items() throws Exception {
        mvc.perform(get("/api/items?limit=100&cursor=" + cursorOf("7"))).andExpect(status().isOk());
        verify(items).findByIdLessThanOrderByIdDesc(7, Limit.of(101));
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "limit=0",
                "limit=-1",
                "limit=101",
                "limit=ten",
                "limit=",
                "cursor=",
                "cursor=nonsense",
                "cursor=7",
                "cursor=MA",
                "cursor=Nw%3D%3D",
                "cursor=%C3%A9"
            })
    void pg03RejectsAWrongQueryWith400(String query) throws Exception {
        mvc.perform(get(URI.create("/api/items?" + query)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Bad Request"));
        verifyNoInteractions(items);
    }

    @Test
    void storesTheTitleTrimmed() throws Exception {
        when(items.save(any(Item.class))).thenAnswer(call -> {
            Item item = call.getArgument(0);
            return saved(7, item.getTitle());
        });
        mvc.perform(post("/api/items").contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"  first  \"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(7))
                .andExpect(jsonPath("$.title").value("first"));
    }

    @ParameterizedTest
    @ValueSource(
            strings = {
                "{}",
                "{\"title\":null}",
                "{\"title\":\"\"}",
                "{\"title\":\"   \"}",
                "{\"title\":5}",
                "{\"title\":true}",
                "{\"title\":[\"a\"]}",
                "{\"title\":{\"a\":1}}",
                "{\"title\":\"a\\u0000b\"}",
                "not json",
                "[]",
                ""
            })
    void rejectsInvalidInputWith400(String body) throws Exception {
        mvc.perform(post("/api/items").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.statusCode").value(400))
                .andExpect(jsonPath("$.error").value("Bad Request"))
                .andExpect(jsonPath("$.message").isArray());
    }

    @Test
    void rejectsATitleOf201Characters() throws Exception {
        mvc.perform(post("/api/items")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"" + "x".repeat(201) + "\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void acceptsATitleOf200Characters() throws Exception {
        when(items.save(any(Item.class))).thenAnswer(call -> saved(1, ((Item) call.getArgument(0)).getTitle()));
        mvc.perform(post("/api/items")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"" + "x".repeat(200) + "\"}"))
                .andExpect(status().isCreated());
    }
}
