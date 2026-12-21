package io.sentineliq;

import io.sentineliq.application.service.H2BackupService;
import io.sentineliq.application.service.IngestionWriteHealthIndicator;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.h2.jdbcx.JdbcDataSource;
import java.nio.file.*;
import static org.junit.jupiter.api.Assertions.*;

class H2RestoreTest {
    private JdbcDataSource db(Path dir) {
        var source = new JdbcDataSource();
        source.setURL("jdbc:h2:file:" + dir.resolve("sentineliq") + ";MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;WRITE_DELAY=0");
        source.setUser("sa");
        return source;
    }
    @Test void restoresCommittedRecordsAndPendingDelivery(@TempDir Path dir) throws Exception {
        var source = db(dir);
        org.flywaydb.core.Flyway.configure().dataSource(source).load().migrate();
        Path archive;
        try (var c = source.getConnection(); var sql = c.createStatement()) {
            sql.executeUpdate("insert into incidents(id,title,severity,status,started_at) values('i','checkout','ERROR','OPEN',current_timestamp)");
            sql.executeUpdate("insert into processing_records(event_id,stage,status) values('p','INGESTED','SUCCESS')");
            sql.executeUpdate("insert into event_outbox(kind,event_id,routing_key,payload,attempts) values('RAW','p','checkout','{}',2)");
            sql.executeUpdate("insert into audit_logs(actor,action,entity,entity_id) values('operator','DETECTED','incident','i')");
            sql.executeUpdate("insert into events(event_id,schema_version,occurred_at,received_at,source,service,environment,event_type,severity,message) values('e','1',current_timestamp,current_timestamp,'test','checkout','test','request','INFO','fixture')");
            archive = H2BackupService.backup(c, dir.resolve("archives"));
        }
        var target = Files.createDirectory(dir.resolve("restored"));
        org.h2.tools.Restore.execute(archive.toString(),target.toString(),"sentineliq");
        for (var database : java.util.List.of(source,db(target))) {
            assertEquals("UP",new IngestionWriteHealthIndicator(database).health().getStatus().getCode());
            var jdbc = new org.springframework.jdbc.core.JdbcTemplate(database);
            for (var table : java.util.List.of("incidents","processing_records","audit_logs","event_outbox","events"))
                assertEquals(1,jdbc.queryForObject("select count(*) from " + table,Integer.class));
            assertEquals(2,jdbc.queryForObject("select attempts from event_outbox where event_id='p' and not completed",Integer.class));
        }
    }
}
