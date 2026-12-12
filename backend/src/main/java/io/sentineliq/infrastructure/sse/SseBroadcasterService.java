package io.sentineliq.infrastructure.sse;

import io.sentineliq.api.dto.SseMessageDto;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicLong;

@Service
public class SseBroadcasterService {

    private static final Logger log = LoggerFactory.getLogger(SseBroadcasterService.class);
    private static final Long EMITTER_TIMEOUT = 300_000L; // 5 minutes

    private final List<SseEmitter> emitters = new CopyOnWriteArrayList<>();
    private final AtomicLong messageCounter = new AtomicLong(0);

    public SseEmitter registerClient() {
        SseEmitter emitter = new SseEmitter(EMITTER_TIMEOUT);

        emitter.onCompletion(() -> {
            log.debug("SSE client completed");
            emitters.remove(emitter);
        });

        emitter.onTimeout(() -> {
            log.debug("SSE client timed out");
            emitter.complete();
            emitters.remove(emitter);
        });

        emitter.onError(ex -> {
            log.debug("SSE client error: {}", ex.getMessage());
            emitters.remove(emitter);
        });

        emitters.add(emitter);

        // Send initial connect greeting event
        try {
            emitter.send(SseEmitter.event()
                    .name("CONNECTED")
                    .id("init-" + System.currentTimeMillis())
                    .data(Map.of(
                            "status", "CONNECTED",
                            "timestamp", Instant.now().toString(),
                            "serverTime", System.currentTimeMillis()
                    )));
        } catch (IOException e) {
            emitters.remove(emitter);
        }

        return emitter;
    }

    public void broadcast(String type, String eventId, Object payload) {
        long seq = messageCounter.incrementAndGet();
        String id = eventId != null ? eventId : "msg-" + seq;
        SseMessageDto message = new SseMessageDto(id, type, payload);

        List<SseEmitter> deadEmitters = new CopyOnWriteArrayList<>();

        for (SseEmitter emitter : emitters) {
            try {
                emitter.send(SseEmitter.event()
                        .name(type)
                        .id(id)
                        .data(message));
            } catch (Exception e) {
                deadEmitters.add(emitter);
            }
        }

        if (!deadEmitters.isEmpty()) {
            emitters.removeAll(deadEmitters);
            log.debug("Removed {} dead SSE emitters, {} active remaining", deadEmitters.size(), emitters.size());
        }
    }

    @Scheduled(fixedRate = 15000)
    public void sendHeartbeat() {
        if (emitters.isEmpty()) {
            return;
        }
        broadcast("HEARTBEAT", "hb-" + System.currentTimeMillis(), Map.of("heartbeat", true, "timestamp", Instant.now().toString()));
    }

    public int getActiveClientCount() {
        return emitters.size();
    }
}
