import io.sentineliq.application.service.InvestigationMetrics;
import io.sentineliq.domain.repository.EventRepository;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.Locale;
import java.util.Map;
import org.flywaydb.core.Flyway;
import org.springframework.data.jpa.repository.Query;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

/** Data-only measurement. Always creates a private, in-memory H2 database. */
public class AnalyticsTiming {
    public static void main(String[] args) throws Exception {
        String url = "jdbc:h2:mem:analytics_timing;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE";
        try (var connection = java.sql.DriverManager.getConnection(url, "sa", "")) {
            var data = new SingleConnectionDataSource(connection, true);
            var flyway = Flyway.configure().dataSource(data).locations("classpath:db/migration").load();
            flyway.migrate();
            flyway.validate();
            var jdbc = new JdbcTemplate(data);
            int rows = jdbc.update("""
                insert into events(event_id,schema_version,occurred_at,received_at,source,service,
                    environment,event_type,severity,message)
                select concat('bench-',n),'1',dateadd(second,n,timestamp '2026-01-01 00:00:00'),
                    timestamp '2026-01-01 08:00:00','fixture',concat('service-',mod(n,8)),
                    'test','request',case when mod(n,10)=0 then 'ERROR' else 'INFO' end,'fixture'
                from system_range(1,25000) as series(n)
                """);
            if (rows != 25000) throw new AssertionError("Expected 25000 fixture rows, got " + rows);
            var named = new NamedParameterJdbcTemplate(data);
            String sql = EventRepository.class.getMethod("recentCounts", Instant.class, Instant.class, Instant.class)
                    .getAnnotation(Query.class).value();
            var metrics = new InvestigationMetrics(jdbc);
            int warmup = 8;
            int runs = 40;
            long[] countsTimes = new long[runs];
            long[] metricsTimes = new long[runs];
            // Slide the end on each round so a cached identical parameter set cannot serve the result.
            for (int i = 0; i < warmup + runs; i++) {
                LocalDateTime end = LocalDateTime.of(2026, 1, 1, 6, 0).plusSeconds(i);
                var params = Map.of("hourStart", end.minusHours(1), "minuteStart", end.minusMinutes(1), "until", end);
                long start = System.nanoTime();
                var counts = named.queryForMap(sql, params);
                long countsNs = System.nanoTime() - start;
                if (((Number) counts.get("total")).longValue() != 3600 || ((Number) counts.get("recent")).longValue() != 60)
                    throw new AssertionError("Unexpected live counts " + counts);
                start = System.nanoTime();
                var result = metrics.measure(end.minusHours(1).toInstant(ZoneOffset.UTC), end.toInstant(ZoneOffset.UTC));
                long metricsNs = System.nanoTime() - start;
                if (result.reliability().size() != 8 || result.reliability().stream().mapToLong(r -> r.samples()).sum() != 3600
                        || result.reliability().stream().mapToLong(r -> r.errors()).sum() != 360
                        || result.mttaMinutes() != null || result.mttrMinutes() != null)
                    throw new AssertionError("Unexpected investigation aggregates " + result);
                if (i >= warmup) {
                    countsTimes[i - warmup] = countsNs;
                    metricsTimes[i - warmup] = metricsNs;
                }
            }
            System.out.printf("H2 %s, rows=%d services=8 hourRows=3600 warmup=%d measured=%d%n",
                    connection.getMetaData().getDatabaseProductVersion(), rows, warmup, runs);
            report("recentCounts", countsTimes);
            report("InvestigationMetrics.measure", metricsTimes);
        }
    }

    private static void report(String name, long[] times) {
        Arrays.sort(times);
        System.out.printf(Locale.ROOT, "%s nearest-rank p50=%.3f ms p95=%.3f ms%n", name,
                times[(times.length - 1) / 2] / 1e6, times[(int) Math.ceil(times.length * .95) - 1] / 1e6);
    }
}
