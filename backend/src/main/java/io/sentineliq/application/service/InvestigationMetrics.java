package io.sentineliq.application.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.Instant;
import java.util.List;

@Service
public class InvestigationMetrics {
    public record SeverityCount(String severity, long incidents, long previousIncidents) {}
    public record ServiceCount(String service, long incidents) {}
    public record Reliability(String service, long samples, long errors) {}
    public record Window(Instant from, Instant until, long incidents, long anomalies, long previousIncidents, long previousAnomalies,
                         Double mttaMinutes, Double mttrMinutes, long acknowledgedSamples, long resolvedSamples,
                         List<SeverityCount> severity, List<ServiceCount> affected, List<Reliability> reliability) {}

    private final JdbcTemplate jdbc;
    public InvestigationMetrics(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    // PostgreSQL returns NUMERIC for these averages. Preserve NULL for empty windows.
    private static Double minutes(java.sql.ResultSet row, int column) throws java.sql.SQLException {
        double value = row.getDouble(column);
        return row.wasNull() ? null : value;
    }

    public Window measure(Instant from, Instant until) {
        if (!from.isBefore(until)) throw new IllegalArgumentException("Expected a positive time window");
        LocalDateTime start = LocalDateTime.ofInstant(from, ZoneOffset.UTC);
        LocalDateTime end = LocalDateTime.ofInstant(until, ZoneOffset.UTC);
        LocalDateTime previousStart = start.minus(java.time.Duration.between(from, until));
        var severity = jdbc.query("""
                select severity, count(case when started_at >= ? then 1 end), count(case when started_at < ? then 1 end)
                from incidents where started_at >= ? and started_at < ? group by severity order by severity
                """, (rs, n) -> new SeverityCount(rs.getString(1), rs.getLong(2), rs.getLong(3)),
                start, start, previousStart, end);
        record Counts(long current, long previous) {}
        var anomalies = jdbc.queryForObject("""
                select count(case when created_at >= ? then 1 end), count(case when created_at < ? then 1 end)
                from anomalies where created_at >= ? and created_at < ?
                """, (rs, n) -> new Counts(rs.getLong(1), rs.getLong(2)), start, start, previousStart, end);
        var affected = jdbc.query("""
                select lower(trim(a.service)), count(distinct i.id)
                from incidents i join incident_evidence e on e.incident_id = i.id join anomalies a on a.id = e.anomaly_id
                where i.started_at >= ? and i.started_at < ? group by lower(trim(a.service))
                order by count(distinct i.id) desc, lower(trim(a.service)) limit 50
                """, (rs, n) -> new ServiceCount(rs.getString(1), rs.getLong(2)), start, end);
        var reliability = jdbc.query("""
                select lower(trim(service)), count(*), sum(case when severity in ('ERROR','CRITICAL') then 1 else 0 end)
                from events where occurred_at >= ? and occurred_at < ? group by lower(trim(service))
                order by count(*) desc, lower(trim(service)) limit 50
                """, (rs, n) -> new Reliability(rs.getString(1), rs.getLong(2), rs.getLong(3)), start, end);
        return jdbc.queryForObject("""
                select avg(ack_seconds)/60.0, avg(resolve_seconds)/60.0, count(ack_seconds), count(resolve_seconds)
                from (select case when acknowledged_at >= started_at and acknowledged_at < ?
                          then extract(epoch from acknowledged_at) - extract(epoch from started_at) end as ack_seconds,
                        case when status = 'RESOLVED' and resolved_at >= started_at and resolved_at < ?
                          then extract(epoch from resolved_at) - extract(epoch from started_at) end as resolve_seconds
                      from incidents where started_at >= ? and started_at < ?) durations
                """, (rs, n) -> new Window(from, until, severity.stream().mapToLong(SeverityCount::incidents).sum(),
                anomalies.current(), severity.stream().mapToLong(SeverityCount::previousIncidents).sum(), anomalies.previous(),
                minutes(rs, 1), minutes(rs, 2), rs.getLong(3), rs.getLong(4),
                severity, affected, reliability), end, end, start, end);
    }
}
