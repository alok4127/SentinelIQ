package io.sentineliq.application.service;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import io.sentineliq.api.dto.BatchIngestRequestDto;
import io.sentineliq.api.dto.BatchIngestResponseDto;
import io.sentineliq.api.dto.EventEnvelopeDto;
import io.sentineliq.application.pipeline.CommitActions;
import io.sentineliq.application.pipeline.EventOutbox;
import io.sentineliq.domain.model.ProcessingStage;
import io.sentineliq.domain.model.ProcessingStatus;
import io.sentineliq.domain.repository.ProcessingRecordRepository;
import io.sentineliq.infrastructure.sse.SseBroadcasterService;
import jakarta.validation.Validator;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Service
public class EventIngestionService {
    private final ProcessingRecordRepository records;
    private final EventOutbox outbox;
    private final ObjectMapper mapper;
    private final Validator validator;
    private final TransactionTemplate tx;
    private final SseBroadcasterService stream;

    public EventIngestionService(ProcessingRecordRepository records, EventOutbox outbox,
            ObjectMapper mapper, Validator validator, SseBroadcasterService stream, TransactionTemplate tx) {
        this.records = records;
        this.outbox = outbox;
        this.mapper = mapper;
        this.validator = validator;
        this.stream = stream;
        this.tx = tx;
    }

    public BatchIngestResponseDto ingestBatch(BatchIngestRequestDto batch) {
        return ingest(mapper.valueToTree(batch.getEvents()), true);
    }

    public BatchIngestResponseDto ingestItems(JsonNode items) {
        return ingest(items, false);
    }

    private BatchIngestResponseDto ingest(JsonNode items, boolean internal) {
        List<String> accepted = new ArrayList<>();
        int duplicates = 0;
        int rejected = 0;
        Instant now = Instant.now();
        for (JsonNode item : items) {
            EventEnvelopeDto event;
            try {
                event = mapper.treeToValue(item, EventEnvelopeDto.class);
            } catch (JacksonException malformed) {
                outbox.quarantine(item.path("eventId").asString(null), item, "Invalid event structure");
                rejected++;
                continue;
            }
            String reason = validationError(event, now);
            if (!internal && event != null && ("runtime-probe".equals(event.getSource())
                    || ("sentineliq-backend".equals(event.getService()) && "runtime_sample".equals(event.getEventType())))) {
                reason = "Reserved runtime identity";
            }
            if (reason != null) {
                outbox.quarantine(item.path("eventId").asString(null), item, reason);
                rejected++;
                continue;
            }
            String id = event.getEventId();
            if (Boolean.TRUE.equals(tx.execute(status -> accept(event, now)))) {
                accepted.add(id);
            } else {
                duplicates++;
            }
        }
        return new BatchIngestResponseDto(accepted.size(), rejected, duplicates, accepted,
                accepted.isEmpty() ? "NO_NEW_EVENTS" : "SUCCESS");
    }

    private boolean accept(EventEnvelopeDto event, Instant now) {
        String id = event.getEventId();
        if (!records.claimNewIngestion(id)) {
            return false;
        }
        event.setReceivedAt(now);
        JsonNode payload = mapper.valueToTree(event);
        outbox.enqueue("RAW", id, event.getService(), payload.toString());
        CommitActions.afterCommit(() -> stream.broadcast("EVENT_INGESTED", id, event));
        return true;
    }

    private String validationError(EventEnvelopeDto event, Instant now) {
        if (event == null) return "Event must be an object";
        var violations = validator.validate(event);
        if (!violations.isEmpty()) return violations.iterator().next().getMessage();
        boolean old = event.getOccurredAt().isBefore(now.minusSeconds(86400));
        if (old || event.getOccurredAt().isAfter(now.plusSeconds(300))) {
            var receipt = records.findByEventIdAndStage(event.getEventId(), ProcessingStage.INGESTED);
            // A previously accepted ID remains a duplicate after the freshness window expires.
            boolean knownReceipt = receipt.filter(r -> r.getStatus() == ProcessingStatus.SUCCESS ||
                    (old && r.getStatus() == ProcessingStatus.FAILED)).isPresent();
            if (!knownReceipt && !records.hasNormalizationHistory(event.getEventId())) {
                return "occurredAt is outside the accepted time window";
            }
        }
        return null;
    }
}
