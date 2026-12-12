package io.sentineliq;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.sentineliq.api.dto.*;
import io.sentineliq.application.pipeline.*;
import io.sentineliq.application.service.*;
import io.sentineliq.domain.detector.AnomalyDetectionEngine;
import io.sentineliq.domain.model.*;
import io.sentineliq.domain.repository.IncidentRepository;
import io.sentineliq.infrastructure.sse.SseBroadcasterService;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.support.SendResult;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:phase2;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE",
        "sentineliq.catalog.seed-examples=true", "sentineliq.telemetry.enabled=false", "sentineliq.outbox.initial-delay-ms=3600000"})
@AutoConfigureMockMvc
// Each drain scans the entire shared in-memory queue. Tests intentionally leave
// delayed retries and dead letters, which must never reach another test's sender.
@Sql(statements = "DELETE FROM event_outbox")
class EventIngestionServiceTest {
    @Autowired EventIngestionService ingestion;
    @Autowired EventPipelineDispatcher dispatcher;
    @Autowired EventNormalizationService normalization;
    @Autowired EventOutbox outbox;
    @Autowired ObjectMapper mapper;
    @Autowired Validator validator;
    @Autowired JdbcTemplate db;
    @Autowired TransactionTemplate tx;
    @Autowired ServiceCatalogService services;
    @Autowired IncidentRepository incidents;
    @Autowired MockMvc http;
    @Autowired io.micrometer.core.instrument.MeterRegistry meters;
    @MockitoSpyBean SseBroadcasterService stream;
    @MockitoSpyBean AnomalyDetectionEngine detector;

    static EventEnvelopeDto event(String id) {
        return new EventEnvelopeDto(id, "1.0", Instant.now(), null, "pod", "payment-service",
                "test", "http_request", Severity.INFO, null, null, null, "ok", Map.of("httpStatus", 200));
    }

    private BatchIngestResponseDto ingest(String id) {
        return ingestion.ingestBatch(new BatchIngestRequestDto(List.of(event(id))));
    }

    private int count(String sql, String id) {
        return db.queryForObject(sql, Integer.class, id);
    }

    @Test
    void dashboardCanOmitSearchAndTimeBoundsAndSearchByTrace() throws Exception {
        var probe = event("probe-filter");
        probe.setEventType("runtime_sample");
        probe.setService("sentineliq-backend");
        probe.setTraceId("ProbeTrace42");
        assertEquals(1, ingestion.ingestBatch(new BatchIngestRequestDto(List.of(probe))).getAccepted());
        dispatcher.drain();
        http.perform(get("/api/events").param("service", "sentineliq-backend")
                        .param("eventType", "runtime_sample").param("size", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.content[0].eventId").value("probe-filter"));
        http.perform(get("/api/events").param("search", "probetrace42"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].eventId").value("probe-filter"));
        http.perform(get("/api/events").param("search", "probetrace42")
                        .param("from", probe.getOccurredAt().plusSeconds(2).toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalElements").value(0));
        http.perform(get("/api/incidents").param("size", "4")).andExpect(status().isOk());
        for (String window : List.of("15m", "1h")) {
            http.perform(get("/api/analytics/overview").param("window", window))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.timeSeriesVolume").isNotEmpty())
                    .andExpect(jsonPath("$.investigation.reliability[?(@.service == 'sentineliq-backend')]").isNotEmpty());
        }
    }

    @Test
    void concurrentDuplicatesCommitOneClaimPayloadAndNotification() throws Exception {
        var pool = Executors.newFixedThreadPool(4);
        var start = new CyclicBarrier(4);
        try {
            Callable<BatchIngestResponseDto> submit = () -> {
                start.await(10, TimeUnit.SECONDS);
                return ingest("concurrent");
            };
            int accepted = 0, duplicates = 0;
            for (var future : pool.invokeAll(List.of(submit, submit, submit, submit))) {
                var result = future.get();
                accepted += result.getAccepted();
                duplicates += result.getDuplicates();
            }
            assertEquals(1, accepted);
            assertEquals(3, duplicates);
            assertEquals(1, count("select count(*) from event_outbox where event_id=?", "concurrent"));
            verify(stream).broadcast(eq("EVENT_INGESTED"), eq("concurrent"), any());
            verify(stream, never()).broadcast(eq("EVENT_NORMALIZED"), eq("concurrent"), any());
            dispatcher.drain();
            assertEquals(1, count("select count(*) from events where event_id=?", "concurrent"));
            verify(stream).broadcast(eq("EVENT_NORMALIZED"), eq("concurrent"), any());
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void rollbackSuppressesSseAndPendingWork() {
        tx.executeWithoutResult(status -> {
            assertEquals(1, ingest("rollback").getAccepted());
            verify(stream, never()).broadcast(eq("EVENT_INGESTED"), eq("rollback"), any());
            status.setRollbackOnly();
        });
        assertEquals(0, count("select count(*) from event_outbox where event_id=?", "rollback"));
        assertEquals(0, count("select count(*) from processing_records where event_id=?", "rollback"));
        verify(stream, never()).broadcast(eq("EVENT_INGESTED"), eq("rollback"), any());
        assertEquals(1, ingest("rollback").getAccepted());
        verify(stream).broadcast(eq("EVENT_INGESTED"), eq("rollback"), any());
        dispatcher.drain();
    }

    @Test
    void mixedHttpBatchQuarantinesInvalidItemsAndPreservesEscapedPayload() throws Exception {
        var accepted = meters.counter("sentineliq.ingestion.events", "result", "accepted");
        var duplicate = meters.counter("sentineliq.ingestion.events", "result", "duplicate");
        var rejected = meters.counter("sentineliq.ingestion.events", "result", "rejected");
        double beforeAccepted = accepted.count();
        double beforeDuplicate = duplicate.count();
        double beforeRejected = rejected.count();
        var items = mapper.createArrayNode();
        items.add(mapper.valueToTree(event("mixed")));
        var invalid = mapper.valueToTree(event("bad"));
        ((com.fasterxml.jackson.databind.node.ObjectNode) invalid).put("severity", "unknown\"severity");
        items.add(invalid);
        items.addNull();
        var missingService = event("blank-service");
        missingService.setService(" ");
        items.add(mapper.valueToTree(missingService));
        var expired = event("expired");
        expired.setOccurredAt(Instant.now().minusSeconds(172800));
        items.add(mapper.valueToTree(expired));
        items.add(mapper.valueToTree(event("x".repeat(65))));
        items.add(mapper.valueToTree(event("mixed")));
        http.perform(post("/api/ingest/events").contentType("application/json")
                    .content(mapper.createObjectNode().set("events", items).toString()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.accepted").value(1))
                .andExpect(jsonPath("$.duplicates").value(1)).andExpect(jsonPath("$.rejected").value(5))
                .andExpect(jsonPath("$.eventIds[0]").value("mixed"));
        assertEquals(beforeAccepted + 1, accepted.count());
        assertEquals(beforeDuplicate + 1, duplicate.count());
        assertEquals(beforeRejected + 5, rejected.count());

        var letter = db.queryForObject("select payload from event_outbox where routing_key='bad'", String.class);
        assertEquals(invalid, mapper.readTree(letter).get("payload"));
        dispatcher.drain();
    }

    @Test
    void failedNormalizationRollsBackAndIsRetriedIncludingLegacyFailedStage() {
        ingest("retry");
        db.update("insert into processing_records(event_id,stage,status) values ('retry','NORMALIZED','FAILED')");
        doThrow(new IllegalStateException("detector unavailable")).doCallRealMethod()
                .when(detector).evaluateEvent(argThat(e -> e != null && "retry".equals(e.getEventId())), any());
        dispatcher.drain();
        assertEquals(0, count("select count(*) from events where event_id=?", "retry"));
        assertEquals(1, count("select attempts from event_outbox where event_id=?", "retry"));
        assertEquals("FAILED", db.queryForObject("select status from processing_records where event_id='retry' and stage='NORMALIZED'", String.class));
        db.update("update event_outbox set available_at=CURRENT_TIMESTAMP where event_id='retry'");
        dispatcher.drain();
        assertEquals(1, count("select count(*) from events where event_id=?", "retry"));
        assertEquals(0, count("select count(*) from event_outbox where event_id=?", "retry"));
        assertEquals("SUCCESS", db.queryForObject("select status from processing_records where event_id='retry' and stage='NORMALIZED'", String.class));
    }

    @Test
    @SuppressWarnings("unchecked")
    void failedKafkaFutureRetainsPayloadUntilAckAndConsumerReplayIsIdempotent() throws Exception {
        assertEquals(0, db.queryForObject("select count(*) from event_outbox", Integer.class));
        KafkaTemplate<String,String> kafka = mock(KafkaTemplate.class);
        var sender = new EventPipelineDispatcher(db, tx, normalization, mapper, kafka, true);
        ReflectionTestUtils.setField(sender, "rawTopic", "raw");
        ReflectionTestUtils.setField(sender, "dlqTopic", "dlq");
        var failure = new CompletableFuture<SendResult<String,String>>();
        when(kafka.send(eq("raw"), eq("payment-service"), anyString())).thenReturn(failure)
                .thenReturn(CompletableFuture.completedFuture(null));
        ingest("kafka");
        var pool = Executors.newSingleThreadExecutor();
        try {
            var sending = pool.submit(sender::drain);
            verify(kafka, timeout(5000)).send(eq("raw"), eq("payment-service"), anyString());
            assertFalse(sending.isDone());
            failure.completeExceptionally(new IllegalStateException("broker unavailable"));
            sending.get(10, TimeUnit.SECONDS);
        } finally {
            pool.shutdownNow();
        }
        assertEquals(1, count("select attempts from event_outbox where event_id=?", "kafka"));
        String payload = db.queryForObject("select payload from event_outbox where event_id='kafka'", String.class);
        db.update("update event_outbox set available_at=CURRENT_TIMESTAMP where event_id='kafka'");
        sender.drain();
        assertEquals(1, count("select count(*) from event_outbox where event_id=?", "kafka"));
        var consumer = new RawEventConsumer(mapper, validator, outbox);
        var record = new org.apache.kafka.clients.consumer.ConsumerRecord<>("raw", 0, 1, "payment-service", payload);
        db.update("update event_outbox set available_at=CURRENT_TIMESTAMP where event_id='kafka'");
        sender.drain();
        verify(kafka, times(3)).send(eq("raw"), eq("payment-service"), anyString());
        consumer.consume(record);
        assertEquals(0, count("select count(*) from event_outbox where kind='RAW' and event_id=?", "kafka"));
        consumer.consume(record);
        dispatcher.drain();
        consumer.consume(record);
        dispatcher.drain();
        assertEquals(1, count("select count(*) from events where event_id=?", "kafka"));
        verify(detector).evaluateEvent(argThat(e -> "kafka".equals(e.getEventId())), any());
    }

    @Test
    void replayRepairsLegacyReceiptWithoutPayload() {
        db.update("insert into processing_records(event_id,stage,status) values ('legacy','INGESTED','FAILED')");
        assertEquals(1, ingest("legacy").getAccepted());
        assertEquals(1, ingest("legacy").getDuplicates());
        dispatcher.drain();
        assertEquals(1, count("select count(*) from events where event_id=?", "legacy"));
    }

    @Test
    void rollbackDoesNotAdvanceDetectorWindowOrCooldown() {
        EventEntity sample = new EventEntity();
        sample.setService("rollback-detector");
        sample.setSeverity(Severity.INFO);
        sample.setEventType("http_request");
        sample.setOccurredAt(Instant.now());
        for (int i = 0; i < 19; i++) detector.evaluateEvent(sample, Map.of("httpStatus", 200));
        tx.executeWithoutResult(status -> {
            detector.evaluateEvent(sample, Map.of("httpStatus", 504));
            status.setRollbackOnly();
        });
        verify(stream, never()).broadcast(eq("ANOMALY_DETECTED"), anyString(), any());
        tx.executeWithoutResult(status -> detector.evaluateEvent(sample, Map.of("httpStatus", 504)));
        assertEquals(5.0, db.queryForObject(
                "select observed from anomalies where service='rollback-detector' and metric='timeout_rate'", Double.class));
        verify(stream).broadcast(eq("ANOMALY_DETECTED"), anyString(), any());
    }

    @Test
    void quietServiceKeepsUnresolvedIncidentAndMatchesExactName() {
        incidents.save(new Incident("quiet-inc", "outage", Severity.CRITICAL, IncidentStatus.INVESTIGATING,
                Instant.now(), "quiet", "test", "[\"auth-service\",\"order-service-canary\"]"));
        var quiet = services.getServiceByName("auth-service");
        assertEquals(0, quiet.getThroughputRps());
        assertEquals(1, quiet.getActiveIncidentsCount());
        assertEquals(HealthStatus.CRITICAL, quiet.getHealthStatus());
        assertEquals(0, services.getServiceByName("order-service").getActiveIncidentsCount());
    }

    @Test
    void repeatedlyFailingRowBacksOffWithoutBlockingAnotherEvent() {
        ingest("delayed");
        ingest("processable");
        db.update("update event_outbox set attempts=20 where event_id='delayed'");
        doThrow(new IllegalStateException("processing failed")).when(detector)
                .evaluateEvent(argThat(e -> e != null && "delayed".equals(e.getEventId())), any());

        Instant before = Instant.now();
        dispatcher.drain();
        Instant available = db.queryForObject("select available_at from event_outbox where event_id='delayed'",
                java.sql.Timestamp.class).toInstant();
        assertFalse(available.isBefore(before.plusSeconds(299)));
        assertFalse(available.isAfter(Instant.now().plusSeconds(301)));
        assertEquals(21, count("select attempts from event_outbox where event_id=?", "delayed"));
        assertEquals(1, count("select count(*) from events where event_id=?", "processable"));
    }

    @Test
    void malformedJsonReturnsClientErrorAndRequestId() throws Exception {
        http.perform(post("/api/ingest/events").contentType("application/json").content("{"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode").value("INVALID_REQUEST"))
                .andExpect(header().exists("X-Request-ID"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"));
    }

    @Test
    void oversizedBatchIsRejectedBeforeProcessing() throws Exception {
        String payload = mapper.writeValueAsString(Map.of("events", java.util.Collections.nCopies(1001, Map.of())));
        http.perform(post("/api/ingest/events").contentType("application/json").content(payload))
                .andExpect(status().is(413))
                .andExpect(jsonPath("$.status").value(413));
    }

    @Test
    @org.junit.jupiter.api.extension.ExtendWith(org.springframework.boot.test.system.OutputCaptureExtension.class)
    void invalidPageSizeReturnsClientError(org.springframework.boot.test.system.CapturedOutput output) throws Exception {
        var response = http.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/anomalies")
                        .param("size", "0").header("X-Request-ID", "untrusted-id"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("size must be positive"))
                .andReturn().getResponse();
        String requestId = response.getHeader("X-Request-ID");
        assertNotNull(requestId);
        assertEquals(requestId, java.util.UUID.fromString(requestId).toString());
        assertTrue(output.getAll().contains("requestId=" + requestId));
    }

    @Test
    void serviceAnomalyPagesExcludeOtherServicesAndBreakTimestampTiesById() throws Exception {
        for (String id : List.of("p5-a", "p5-b", "p5-z", "p5-old")) {
            db.update("""
                    INSERT INTO anomalies(id,service,metric,observed,baseline,score,detector_version,
                        window_start,window_end,created_at)
                    VALUES (?,?,'latency',1,1,1,'test',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,?)
                    """, id, id.equals("p5-z") ? "other-test" : "selected-test",
                    java.sql.Timestamp.valueOf(id.equals("p5-old") ? "2025-01-01 00:00:00" : "2025-02-01 00:00:00"));
        }
        List<String> expected = List.of("p5-b", "p5-a", "p5-old");
        for (int page = 0; page < expected.size(); page++) {
            http.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/anomalies")
                    .param("service", "selected-test").param("size", "1").param("page", String.valueOf(page)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.totalElements").value(3))
                    .andExpect(jsonPath("$.content[0].id").value(expected.get(page)));
        }
    }

    @Test
    void retriesAfterTheFreshnessWindowStillCountAsDuplicates() {
        var item = event("archived-accepted");
        assertEquals(1, ingestion.ingestBatch(new BatchIngestRequestDto(List.of(item))).getAccepted());
        item.setOccurredAt(Instant.now().minusSeconds(90000));
        var result = ingestion.ingestBatch(new BatchIngestRequestDto(List.of(item)));
        assertEquals(1, result.getDuplicates());
        assertEquals(0, result.getRejected());
        assertEquals(1, count("select count(*) from event_outbox where event_id=?", item.getEventId()));
    }

    @Test
    void brokerFirstEventSharesReceiptWithHttpAndReplaySchedulesNoMoreWork() throws Exception {
        var item = event("broker-first");
        var record = new org.apache.kafka.clients.consumer.ConsumerRecord<>("raw", 0, 51L,
                item.getService(), mapper.writeValueAsString(item));
        var consumer = new RawEventConsumer(mapper, validator, outbox);
        consumer.consume(record);
        item.setMessage("second producer");
        var response = ingestion.ingestBatch(new BatchIngestRequestDto(List.of(item)));
        assertEquals(0, response.getAccepted());
        assertEquals(1, response.getDuplicates());
        dispatcher.drain();
        consumer.consume(record);
        assertEquals(0, count("select count(*) from event_outbox where event_id=?", item.getEventId()));
        assertEquals("ok", db.queryForObject("select message from events where event_id=?", String.class, item.getEventId()));
        assertEquals(1, count("select count(*) from processing_records where stage='INGESTED' and event_id=?", item.getEventId()));
    }

    @Test
    void legacyBrokerHandoffIsRecognizedWithoutOverwritingTheOriginalPayload() throws Exception {
        var item = event("broker-before-receipts");
        outbox.enqueue("NORMALIZE", item.getEventId(), item.getService(), mapper.writeValueAsString(item));
        item.setMessage("different replay");
        item.setOccurredAt(Instant.now().minusSeconds(90000));
        var replay = ingestion.ingestBatch(new BatchIngestRequestDto(List.of(item)));
        assertEquals(1, replay.getDuplicates());
        assertEquals(0, replay.getRejected());
        dispatcher.drain();
        assertEquals("ok", db.queryForObject("select message from events where event_id=?", String.class, item.getEventId()));
        verify(stream, never()).broadcast(eq("EVENT_INGESTED"), eq(item.getEventId()), any());
    }

    @Test
    void completedLegacyBrokerEventCanBeReplayedFromEitherIngress() throws Exception {
        for (boolean brokerFirst : List.of(false, true)) {
            var item = event("legacy-normalized-" + brokerFirst);
            String id = item.getEventId();
            normalization.normalizeAndProcess(item);
            assertEquals(0, count("select count(*) from processing_records where event_id=? and stage='INGESTED'", id));
            item.setMessage("conflicting replay");
            String payload = mapper.writeValueAsString(item);
            if (brokerFirst) outbox.receiveRaw(id, item.getService(), payload);
            item.setOccurredAt(Instant.now().minusSeconds(90000));
            var response = ingestion.ingestBatch(new BatchIngestRequestDto(List.of(item)));
            assertEquals(1, response.getDuplicates());
            assertEquals(0, response.getAccepted());
            assertEquals(0, response.getRejected());
            outbox.receiveRaw(id, item.getService(), payload);
            assertEquals(0, count("select count(*) from event_outbox where event_id=?", id));
            assertEquals(1, count("select count(*) from processing_records where event_id=? and stage='INGESTED' and status='SUCCESS'", id));
            assertEquals(1, count("select attempt_count from processing_records where event_id=? and stage='NORMALIZED'", id));
            assertEquals("ok", db.queryForObject("select message from events where event_id=?", String.class, id));
            verify(stream, never()).broadcast(eq("EVENT_INGESTED"), eq(id), any());
        }
    }

    @Test
    void gatewayStampsReceiptAndPreservesExistingCatalogIdentity() throws Exception {
        db.update("insert into services(id,name,environment,tier,dependencies) values ('srv-probe-new','curated','test','Tier 1','[]')");
        var item = event("catalog-id-conflict");
        item.setService("probe-new");
        item.setReceivedAt(Instant.EPOCH);
        Instant before = Instant.now();
        assertEquals(1, ingestion.ingestBatch(new BatchIngestRequestDto(List.of(item))).getAccepted());
        String raw = db.queryForObject("select payload from event_outbox where event_id=?", String.class, item.getEventId());
        assertFalse(mapper.readValue(raw, EventEnvelopeDto.class).getReceivedAt().isBefore(before));
        dispatcher.drain();
        assertEquals(1, count("select count(*) from events where event_id=?", item.getEventId()));
        assertEquals("curated", db.queryForObject("select name from services where id='srv-probe-new'", String.class));
        assertEquals(1, count("select count(*) from services where name=?", item.getService()));
    }

    @Test
    void brokerCollisionPreservesAcceptedPayloadAndMalformedReplayCreatesOneLetter() throws Exception {
        var event = event("accepted-copy");
        ingestion.ingestBatch(new BatchIngestRequestDto(List.of(event)));
        event.setMessage("conflicting message");
        var consumer = new RawEventConsumer(mapper, validator, outbox);
        consumer.consume(new org.apache.kafka.clients.consumer.ConsumerRecord<>("raw", 0, 12L,
                event.getService(), mapper.writeValueAsString(event)));
        String persisted = db.queryForObject("select payload from event_outbox where kind='NORMALIZE' and event_id=?", String.class, event.getEventId());
        assertEquals("ok", mapper.readTree(persisted).path("message").asText());
        assertEquals(1, count("select count(*) from event_outbox where kind='DLQ' and routing_key=?", event.getEventId()));
        var broken = new org.apache.kafka.clients.consumer.ConsumerRecord<>("raw", 3, 41L, "service", "{invalid");
        consumer.consume(broken);
        consumer.consume(broken);
        assertEquals(1, db.queryForObject("select count(*) from event_outbox where kind='DLQ' and payload like '%{invalid%'", Integer.class));
    }
}
