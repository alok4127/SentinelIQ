package io.sentineliq.api.controller;

import io.sentineliq.config.access.RequiresAccess;
import static io.sentineliq.config.access.RequiresAccess.Capability.*;
import com.fasterxml.jackson.databind.JsonNode;
import io.sentineliq.api.dto.BatchIngestResponseDto;
import io.sentineliq.application.service.EventIngestionService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/ingest")
public class IngestionController {
    private final EventIngestionService ingestion;

    private final io.micrometer.core.instrument.MeterRegistry metrics;

    public IngestionController(EventIngestionService ingestion, io.micrometer.core.instrument.MeterRegistry metrics) {
        this.metrics = metrics;
        this.ingestion = ingestion;
    }

    @RequiresAccess(INGEST)
    @PostMapping("/events")
    public ResponseEntity<BatchIngestResponseDto> ingestEvents(@RequestBody JsonNode request) {
        JsonNode events = request.path("events");
        if (!events.isArray() || events.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "events must be a nonempty array");
        }
        if (events.size() > 1000) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "Maximum 1000 events per request");
        }
        var result = ingestion.ingestItems(events);
        metrics.counter("sentineliq.ingestion.events", "result", "accepted").increment(result.getAccepted());
        metrics.counter("sentineliq.ingestion.events", "result", "duplicate").increment(result.getDuplicates());
        metrics.counter("sentineliq.ingestion.events", "result", "rejected").increment(result.getRejected());
        return ResponseEntity.ok(result);
    }
}
