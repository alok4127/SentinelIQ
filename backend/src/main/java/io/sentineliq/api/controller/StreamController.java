package io.sentineliq.api.controller;

import io.sentineliq.config.access.RequiresAccess;
import static io.sentineliq.config.access.RequiresAccess.Capability.*;
import io.sentineliq.infrastructure.sse.SseBroadcasterService;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api")
public class StreamController {

    private final SseBroadcasterService sseBroadcasterService;

    public StreamController(SseBroadcasterService sseBroadcasterService) {
        this.sseBroadcasterService = sseBroadcasterService;
    }

    @RequiresAccess(READ)
    @GetMapping(value = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter streamEvents(jakarta.servlet.http.HttpServletRequest request) {
        return sseBroadcasterService.registerClient((java.util.function.BooleanSupplier) request.getAttribute("sentineliq.streamLease"));
    }
}
