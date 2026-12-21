package io.sentineliq;

import io.sentineliq.application.pipeline.EventPipelineDispatcher;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.http.MediaType;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
    "spring.datasource.url=jdbc:h2:mem:recovery_console;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE",
    "sentineliq.kafka.enabled=false", "sentineliq.telemetry.enabled=false",
    "sentineliq.outbox.initial-delay-ms=3600000"})
@AutoConfigureMockMvc
class RecoveredConsoleTest {
    @Autowired MockMvc http;
    @Autowired EventPipelineDispatcher pipeline;

    @Test void consoleAndDurableIngestion() throws Exception {
        http.perform(get("/dashboard")).andExpect(status().isOk());
        http.perform(get("/api/access")).andExpect(status().isOk());
        var event = """
            {"events":[{"eventId":"recovery-1","service":"checkout","source":"test",
              "eventType":"request","occurredAt":"%s","message":"recovered"}]}
            """.formatted(java.time.Instant.now());
        var path = "/api/ingest/events";
        http.perform(post(path).contentType(MediaType.APPLICATION_JSON).content(event))
                .andExpect(status().isOk()).andExpect(jsonPath("$.accepted").value(1));
        pipeline.drain();
        http.perform(get("/api/events/recovery-1")).andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("recovered"));
        http.perform(post(path).contentType(MediaType.APPLICATION_JSON).content(event))
                .andExpect(status().isOk()).andExpect(jsonPath("$.duplicates").value(1));
        http.perform(get("/api/analytics/overview?window=15m")).andExpect(status().isOk());
        http.perform(post(path).contentType(MediaType.APPLICATION_JSON).content(event.replace("test","runtime-probe")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.rejected").value(1));
        http.perform(post(path).contentType(MediaType.APPLICATION_JSON).content(new byte[2097153]))
                .andExpect(status().isContentTooLarge());
    }
}
