package io.sentineliq.application.service;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.util.UUID;
import javax.sql.DataSource;

import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;
import org.springframework.stereotype.Component;

/** Checks the same table and pooled credentials used to accept an event. */
@Component
public class IngestionWriteHealthIndicator implements HealthIndicator {
    private final DataSource dataSource;

    public IngestionWriteHealthIndicator(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    @Override
    public Health health() {
        boolean connected = false;
        String storage = "Database";
        try (Connection connection = dataSource.getConnection()) {
            var metadata = connection.getMetaData();
            storage = metadata.getDatabaseProductName();
            if ("H2".equals(storage)) {
                String url = metadata.getURL();
                if (url.startsWith("jdbc:h2:mem:")) storage = "H2 (in-memory)";
                else if (url.startsWith("jdbc:h2:file:")) storage = "H2 (file-backed)";
            }
            try (var statement = connection.createStatement()) {
                statement.setQueryTimeout(2);
                try (var result = statement.executeQuery("SELECT 1")) {
                    connected = result.next() && result.getInt(1) == 1;
                }
                if (!connected) throw new SQLException("Connectivity probe returned no result");
            }

            connection.setAutoCommit(false);
            try (PreparedStatement insert = connection.prepareStatement("""
                    INSERT INTO processing_records(event_id, stage, status) VALUES (?, 'INGESTED', 'SUCCESS')
                    """)) {
                insert.setQueryTimeout(2);
                insert.setString(1, "readiness-" + UUID.randomUUID());
                if (insert.executeUpdate() != 1) throw new SQLException("Receipt probe affected no rows");
            } finally {
                connection.rollback();
            }
        } catch (SQLException failure) {
            return Health.down().withDetail("storage", storage).withDetail("connected", connected)
                    .withDetail("writeReady", false).withDetail("sqlState", String.valueOf(failure.getSQLState())).build();
        }
        return Health.up().withDetail("storage", storage).withDetail("connected", true)
                .withDetail("writeReady", true).build();
    }
}
