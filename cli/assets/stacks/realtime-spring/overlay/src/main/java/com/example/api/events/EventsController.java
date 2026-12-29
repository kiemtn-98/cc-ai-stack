package com.example.api.events;

import io.swagger.v3.oas.annotations.Hidden;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** Server-sent events: "data: &lt;list that changed&gt;". Not part of the REST description. */
@Hidden
@RestController
class EventsController {

    private final EventHub hub;
    private final StreamAccess access;

    EventsController(EventHub hub, StreamAccess access) {
        this.hub = hub;
        this.access = access;
    }

    @GetMapping(path = "/api/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    ResponseEntity<SseEmitter> events(HttpServletRequest request) {
        Subscriber who = access.of(request);
        EventHub.Stream stream = hub.open(who);
        // No time limit of its own: the stream ends with the sign-in, the client or the server.
        var emitter = new SseEmitter(0L);
        hub.send(stream, who, emitter);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noCache().noTransform())
                // For nginx, which would otherwise hold the events back.
                .header("X-Accel-Buffering", "no")
                .body(emitter);
    }

    /** Without this HEAD would be answered by the method above: its stream would be held, with all sent thrown away. */
    @RequestMapping(path = "/api/events", method = RequestMethod.HEAD)
    ResponseEntity<Void> headers() {
        return ResponseEntity.ok().build();
    }

    /** A client that went away is no error of the server. */
    @ExceptionHandler(AsyncRequestNotUsableException.class)
    void gone() {}
}
