package io.sentineliq.application.pipeline;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.sentineliq.api.dto.EventEnvelopeDto;
import io.sentineliq.application.service.EventNormalizationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.concurrent.TimeUnit;

@Component
public class EventPipelineDispatcher {
    private static final Logger log = LoggerFactory.getLogger(EventPipelineDispatcher.class);
    private final JdbcTemplate db;
    private final TransactionTemplate tx;
    private final EventNormalizationService normalization;
    private final ObjectMapper mapper;
    private final KafkaTemplate<String, String> kafka;
    private final boolean kafkaEnabled;

    @Value("${sentineliq.kafka.topics.raw}") private String rawTopic;
    @Value("${sentineliq.kafka.topics.dlq}") private String dlqTopic;

    public EventPipelineDispatcher(JdbcTemplate db, TransactionTemplate tx,
            EventNormalizationService normalization, ObjectMapper mapper,
            KafkaTemplate<String, String> kafka,
            @Value("${sentineliq.kafka.enabled:false}") boolean kafkaEnabled) {
        this.db = db;
        this.tx = tx;
        this.normalization = normalization;
        this.mapper = mapper;
        this.kafka = kafka;
        this.kafkaEnabled = kafkaEnabled;
    }

    private record Work(long id, String kind, String key, String payload) {}

    @Scheduled(initialDelayString = "${sentineliq.outbox.initial-delay-ms:500}",
               fixedDelayString = "${sentineliq.outbox.poll-ms:100}")
    public void drain() {
        if (kafkaEnabled) {
            // Local handoffs continue even when a backlog of raw publications fills the first page.
            drainDue(" AND kind='NORMALIZE'", false);
            drainDue(" AND kind <> 'NORMALIZE'", true);
        } else {
            drainDue("", false);
        }
    }

    private void drainDue(String kindFilter, boolean brokerBatch) {
        var candidates = db.queryForList("SELECT id, attempts FROM event_outbox " +
                "WHERE completed=false AND available_at<=CURRENT_TIMESTAMP" + kindFilter +
                " ORDER BY available_at,id LIMIT 100");
        for (var candidate : candidates) {
            if (Thread.currentThread().isInterrupted()) return;
            long id = ((Number) candidate.get("id")).longValue();
            int attempts = ((Number) candidate.get("attempts")).intValue();
            try {
                tx.executeWithoutResult(status -> {
                    var rows = db.query("""
                            SELECT * FROM event_outbox WHERE id=? AND completed=false
                              AND available_at<=CURRENT_TIMESTAMP FOR UPDATE SKIP LOCKED
                            """, (rs, n) -> new Work(id, rs.getString("kind"), rs.getString("routing_key"),
                                rs.getString("payload")), id);
                    if (!rows.isEmpty()) deliver(rows.get(0));
                });
            } catch (RuntimeException failure) {
                // The failed delivery transaction has rolled back, including any local processing.
                log.warn("Outbox retry workId={} exception={}", id, NestedExceptionUtils.getMostSpecificCause(failure).getClass().getSimpleName());
                db.update("""
                        UPDATE event_outbox SET attempts=attempts+1,last_error=?,available_at=?
                        WHERE id=? AND attempts=? AND completed=false AND available_at<=CURRENT_TIMESTAMP
                        """, NestedExceptionUtils.getMostSpecificCause(failure).getClass().getName(),
                        Timestamp.from(Instant.now().plusSeconds(Math.min(300L, 5L << Math.min(6, attempts)))), id, attempts);
                if (brokerBatch) return;

            }
        }
    }

    private void deliver(Work work) {
        try {
            if ("NORMALIZE".equals(work.kind()) || ("RAW".equals(work.kind()) && !kafkaEnabled)) {
                normalization.normalizeAndProcess(mapper.readValue(work.payload(), EventEnvelopeDto.class));
            } else if (!"RAW".equals(work.kind()) && !"DLQ".equals(work.kind())) {
                throw new IllegalStateException("Unknown durable work kind");
            } else if (kafkaEnabled) {
                String topic = "DLQ".equals(work.kind()) ? dlqTopic : rawTopic;
                kafka.send(topic, work.key(), work.payload()).get(30, TimeUnit.SECONDS);
            }
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Interrupted during delivery", interrupted);
        } catch (Exception failure) {
            throw new IllegalStateException("Failed to deliver " + work.kind(), failure);
        }
        if ("DLQ".equals(work.kind())) {
            db.update("UPDATE event_outbox SET completed=true,last_error=NULL WHERE id=?", work.id());
        } else if ("RAW".equals(work.kind()) && kafkaEnabled) {
            // Retain the database copy until the consumer durably hands it to normalization.
            // A delayed or lost Kafka record can be sent again without losing the receipt.
            db.update("UPDATE event_outbox SET available_at=?,last_error=NULL WHERE id=?",
                    Timestamp.from(Instant.now().plusSeconds(300)), work.id());
        } else {
            db.update("DELETE FROM event_outbox WHERE id=?", work.id());
        }
    }

    public boolean isKafkaEnabled() { return kafkaEnabled; }
}
