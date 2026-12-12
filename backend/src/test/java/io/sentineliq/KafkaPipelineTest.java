package io.sentineliq;

import io.sentineliq.api.dto.BatchIngestRequestDto;
import io.sentineliq.application.service.EventIngestionService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.test.context.EmbeddedKafka;
import org.springframework.test.annotation.DirtiesContext;

import java.util.List;
import java.util.concurrent.TimeUnit;

import static org.awaitility.Awaitility.await;
import static org.junit.jupiter.api.Assertions.assertEquals;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:broker;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE",
        "sentineliq.telemetry.enabled=false", "sentineliq.kafka.enabled=true"})
@EmbeddedKafka(partitions = 1, topics = {"sentineliq.events.raw", "sentineliq.dlq"},
        bootstrapServersProperty = "spring.kafka.bootstrap-servers")
@DirtiesContext
class KafkaPipelineTest {
    @Autowired EventIngestionService ingestion;
    @Autowired JdbcTemplate db;
    @Autowired KafkaTemplate<String, String> kafka;

    @Test
    void rawListenerPersistsValidRecordAndQuarantinesMalformedRecord() throws Exception {
        assertEquals(1, ingestion.ingestBatch(new BatchIngestRequestDto(
                List.of(EventIngestionServiceTest.event("broker-roundtrip")))).getAccepted());
        kafka.send("sentineliq.events.raw", "broken", "not-json").get(15, TimeUnit.SECONDS);
        await().atMost(30, TimeUnit.SECONDS).untilAsserted(() -> {
            assertEquals(1, db.queryForObject("select count(*) from events where event_id='broker-roundtrip'", Integer.class));
            assertEquals(1, db.queryForObject("select count(*) from event_outbox where kind='DLQ' and completed=true", Integer.class));
        });
    }
}
