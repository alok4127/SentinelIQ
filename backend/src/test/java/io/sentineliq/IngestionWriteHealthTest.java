package io.sentineliq;

import java.nio.file.Path;
import com.zaxxer.hikari.HikariDataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.io.TempDir;
import io.sentineliq.application.service.IngestionWriteHealthIndicator;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.Test;
import org.springframework.boot.health.contributor.Status;

import static org.junit.jupiter.api.Assertions.*;

class IngestionWriteHealthTest {
    @Test
    void distinguishesWritePermissionFromConnectivityWithoutLeavingReceipts() throws Exception {
        var db = new JdbcDataSource();
        db.setURL("jdbc:h2:mem:writehealth");
        db.setUser("sa");
        try (var keeper = db.getConnection(); var sql = keeper.createStatement()) {
            sql.execute("CREATE TABLE processing_records(event_id VARCHAR(64), stage VARCHAR(64), status VARCHAR(32))");
            var up = new IngestionWriteHealthIndicator(db).health();
            assertEquals(Status.UP, up.getStatus());
            assertEquals("H2 (in-memory)", up.getDetails().get("storage"));
            try (var rows = sql.executeQuery("SELECT COUNT(*) FROM processing_records")) {
                assertTrue(rows.next());
                assertEquals(0, rows.getInt(1));
            }
            sql.execute("CREATE USER reader PASSWORD 'test'");
            sql.execute("GRANT SELECT ON processing_records TO reader");
            var reader = new JdbcDataSource();
            reader.setURL(db.getURL());
            reader.setUser("reader");
            reader.setPassword("test");
            var down = new IngestionWriteHealthIndicator(reader).health();
            assertEquals(Status.DOWN, down.getStatus());
            assertEquals(true, down.getDetails().get("connected"));
            assertEquals(false, down.getDetails().get("writeReady"));
        }
    }

    @Test
    void pooledFileDatabaseStaysWritableAcrossGracefulClose(@TempDir Path directory) throws Exception {
        String url = "jdbc:h2:file:" + directory.resolve("sentineliq").toAbsolutePath()
                + ";WRITE_DELAY=0;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE";
        var migrations = Flyway.configure().dataSource(url, "sa", "").load();
        Flyway.configure().dataSource(url, "sa", "").target("3").load().migrate();
        try (var conn = java.sql.DriverManager.getConnection(url, "sa", "");
             var sql = conn.createStatement()) {
            sql.executeUpdate("insert into audit_logs(actor,action,entity,entity_id,details) values ('historical','CREATE_INCIDENT','Incident','old','original')");
        }
        migrations.migrate();
        assertEquals("4", migrations.info().current().getVersion().toString());
        assertEquals(java.util.List.of("1", "2", "3", "4"), java.util.Arrays.stream(migrations.info().applied())
                .map(m -> m.getVersion().toString()).toList());
        assertTrue(java.util.Arrays.stream(migrations.info().applied())
                .anyMatch(m -> "2".equals(m.getVersion().toString())));

        for (int pass = 0; pass < 2; pass++) {
            try (var pool = new HikariDataSource()) {
                pool.setJdbcUrl(url);
                pool.setUsername("sa");
                pool.setMaximumPoolSize(1);
                var result = new IngestionWriteHealthIndicator(pool).health();
                assertEquals(Status.UP, result.getStatus(), result.toString());
                assertEquals("H2 (file-backed)", result.getDetails().get("storage"));
                try (var connection = pool.getConnection(); var sql = connection.createStatement();
                        var rows = sql.executeQuery("SELECT COUNT(*) FROM processing_records")) {
                    try (var verify = connection.createStatement();
                         var original = verify.executeQuery("select details from audit_logs where entity_id='old'")) {
                        assertTrue(original.next());
                        assertEquals("original", original.getString(1));
                    }
                    assertTrue(connection.getAutoCommit());
                    assertTrue(rows.next());
                    assertEquals(pass, rows.getInt(1));
                }
                if (pass == 0) {
                    try (var connection = pool.getConnection(); var sql = connection.createStatement()) {
                        assertEquals(1, sql.executeUpdate("""
                                INSERT INTO processing_records(event_id, stage, status)
                                VALUES ('graceful-jdbc-check', 'INGESTED', 'SUCCESS')
                                """));
                    }
                }
            }
        }
    }
}
