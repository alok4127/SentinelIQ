package io.sentineliq.application.pipeline;

import io.sentineliq.domain.repository.ProcessingRecordRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Component
public class EventOutbox {
    private final JdbcTemplate db;
    private final ObjectMapper mapper;

    private final ProcessingRecordRepository records;

    public EventOutbox(JdbcTemplate db, ObjectMapper mapper, ProcessingRecordRepository records) {
        this.records = records;
        this.db = db;
        this.mapper = mapper;
    }

    @Transactional
    public void enqueue(String kind, String eventId, String key, String payload) {
        db.update("""
                INSERT INTO event_outbox(kind,event_id,routing_key,payload)
                VALUES (?,?,?,?) ON CONFLICT DO NOTHING
                """, kind, eventId, key, payload);
    }

    @Transactional
    public void receiveRaw(String id, String service, String payload) {
        // An HTTP receipt owns the bytes accepted for that ID. A replay from a broker
        // must not substitute another producer's payload during the durable handoff.
        boolean newIngestion = records.claimNewIngestion(id);
        var copies = db.query("SELECT routing_key, payload FROM event_outbox WHERE kind='RAW' AND event_id=? FOR UPDATE",
                (rs, n) -> new String[]{rs.getString(1), rs.getString(2)}, id);
        if (copies.isEmpty()) {
            // Without a pending HTTP handoff, only the first committed producer schedules work.
            if (newIngestion) enqueue("NORMALIZE", id, service, payload);
            return;
        }
        var original = copies.get(0);
        enqueue("NORMALIZE", id, original[0], original[1]);
        if (!payload.equals(original[1]) && !jsonPayload(payload).equals(jsonPayload(original[1]))) {
            quarantine(id, jsonPayload(payload), "Broker payload differs from committed ingestion payload");
        }
        db.update("DELETE FROM event_outbox WHERE kind='RAW' AND event_id=?", id);
    }

    private JsonNode jsonPayload(String payload) {
        try {
            return mapper.readTree(payload);
        } catch (com.fasterxml.jackson.core.JsonProcessingException malformed) {
            throw new IllegalStateException("Invalid persisted or delivered event JSON", malformed);
        }
    }

    @Transactional
    public void quarantine(String originalId, JsonNode payload, String reason) {
        quarantine(UUID.randomUUID().toString(), originalId, payload, reason);
    }

    @Transactional
    public void quarantine(String quarantineId, String originalId, JsonNode payload, String reason) {
        ObjectNode letter = mapper.createObjectNode();
        letter.put("eventId", originalId);
        letter.put("reason", reason);
        letter.set("payload", payload);
        String stageId = originalId != null && !originalId.isBlank() && originalId.length() <= 64
                ? originalId : quarantineId;
        db.update("""
                INSERT INTO processing_records(event_id,stage,status,error_message)
                VALUES (?,'DEAD_LETTER','DEAD_LETTER',?) ON CONFLICT DO NOTHING
                """, stageId, reason);
        enqueue("DLQ", quarantineId, stageId, letter.toString());
    }
}
