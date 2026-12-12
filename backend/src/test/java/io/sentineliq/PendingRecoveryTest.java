package io.sentineliq;

import io.sentineliq.api.dto.BatchIngestRequestDto;
import io.sentineliq.application.pipeline.EventPipelineDispatcher;
import io.sentineliq.application.service.EventIngestionService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

class PendingRecoveryTest {
    @TempDir Path directory;

    private String databaseUrl() {
        return "jdbc:h2:file:" + directory.resolve("events").toAbsolutePath()
                + ";WRITE_DELAY=0;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE";
    }

    private ConfigurableApplicationContext start() {
        return new SpringApplicationBuilder(SentinelIqApplication.class).web(WebApplicationType.NONE)
                .run("--spring.datasource.url=" + databaseUrl(),
                        "--sentineliq.kafka.enabled=false", "--sentineliq.telemetry.enabled=false",
                        "--sentineliq.outbox.initial-delay-ms=3600000");
    }

    @Test
    void upgradeMakesOnlyUnfinishedV1ReceiptsReplayable() throws Exception {
        org.flywaydb.core.Flyway.configure().dataSource(databaseUrl(), "sa", "").target("1").load().migrate();
        try (var connection = java.sql.DriverManager.getConnection(databaseUrl(), "sa", "");
             var statement = connection.createStatement()) {
            statement.executeUpdate("""
                    insert into processing_records(event_id,stage,status) values
                      ('orphan','INGESTED','SUCCESS'),('done','INGESTED','SUCCESS'),('done','NORMALIZED','SUCCESS')
                    """);
        }
        try (var upgraded = start()) {
            var ingestion = upgraded.getBean(EventIngestionService.class);
            var orphan = EventIngestionServiceTest.event("orphan");
            orphan.setOccurredAt(java.time.Instant.now().minusSeconds(172800));
            var result = ingestion.ingestBatch(new BatchIngestRequestDto(
                    List.of(orphan, EventIngestionServiceTest.event("done"))));
            assertEquals(1, result.getAccepted());
            assertEquals(1, result.getDuplicates());
            upgraded.getBean(EventPipelineDispatcher.class).drain();
            var db = upgraded.getBean(JdbcTemplate.class);
            assertEquals(1, db.queryForObject("select count(*) from events where event_id='orphan'", Integer.class));
        }
    }

    @Test
    void pendingEventSurvivesApplicationAndDatabaseRestartWithoutKafka() {
        try (var first = start()) {
            var result = first.getBean(EventIngestionService.class).ingestBatch(
                    new BatchIngestRequestDto(List.of(EventIngestionServiceTest.event("restart"))));
            assertEquals(1, result.getAccepted());
        }
        try (var second = start()) {
            var db = second.getBean(JdbcTemplate.class);
            assertEquals(1, db.queryForObject("select count(*) from event_outbox", Integer.class));
            second.getBean(EventPipelineDispatcher.class).drain();
            assertEquals(0, db.queryForObject("select count(*) from event_outbox", Integer.class));
            assertEquals(1, db.queryForObject("select count(*) from events where event_id='restart'", Integer.class));
        }
    }
}
