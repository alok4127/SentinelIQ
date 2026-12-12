package io.sentineliq.application.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.sentineliq.domain.model.ServiceNames;
import io.sentineliq.domain.repository.ServiceRepository;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class IncidentIntelligence {
    public record Candidate(String service, long anomalies, long events, Instant firstWindowEnd, Instant lastWindowEnd) {}
    public record Related(String id, String title, long sharedTraces) {}
    public record Dependency(String service, String dependsOn) {}
    public record Observation(String id, String service, String metric, double observed, double baseline, Instant windowEnd) {}
    public record Analysis(List<Candidate> candidates, List<Related> related, List<Dependency> dependencies,
                           List<Observation> firstObservations) {}

    private final JdbcTemplate jdbc;
    private final ServiceRepository catalog;
    private final ObjectMapper mapper;
    public IncidentIntelligence(JdbcTemplate jdbc, ServiceRepository catalog, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.catalog = catalog;
        this.mapper = mapper;
    }

    public Analysis analyze(String id) {
        var candidates = jdbc.query("""
                with observations as (
                  select lower(trim(a.service)) as service, a.id as anomaly_id, cast(null as varchar(64)) as event_id, a.window_end
                  from incident_evidence e join anomalies a on a.id = e.anomaly_id where e.incident_id = ?
                  union all
                  select lower(trim(t.service)), cast(null as varchar(64)), t.event_id, cast(null as timestamp)
                  from incident_evidence e join events t on t.event_id = e.event_id where e.incident_id = ?
                )
                select service, count(distinct anomaly_id), count(distinct event_id), min(window_end), max(window_end)
                from observations group by service
                order by count(distinct anomaly_id) desc, min(window_end) asc nulls last, service limit 50
                """, (rs, n) -> new Candidate(rs.getString(1), rs.getLong(2), rs.getLong(3),
                rs.getTimestamp(4) == null ? null : rs.getObject(4, LocalDateTime.class).toInstant(ZoneOffset.UTC),
                rs.getTimestamp(5) == null ? null : rs.getObject(5, LocalDateTime.class).toInstant(ZoneOffset.UTC)), id, id);
        var related = jdbc.query("""
                select i.id, i.title, count(distinct other.trace_id) as traces
                from (select distinct t.trace_id, t.environment from events t join incident_evidence e
                      on e.event_id = t.event_id where e.incident_id = ? and trim(t.trace_id) <> '') source
                join events other on other.trace_id = source.trace_id and other.environment = source.environment
                join incident_evidence link on link.event_id = other.event_id join incidents i on i.id = link.incident_id
                where i.id <> ? group by i.id, i.title order by traces desc, i.id limit 10
                """, (rs, n) -> new Related(rs.getString(1), rs.getString(2), rs.getLong(3)), id, id);
        Set<String> names = candidates.stream().map(Candidate::service).collect(Collectors.toSet());
        if (names.isEmpty()) return new Analysis(candidates, related, List.of(), List.of());
        var dependencies = catalog.configuredServices(names).stream().flatMap(s ->
                ServiceNames.decode(s.getDependencies(), mapper).stream().map(ServiceNames::identity)
                        .filter(names::contains).map(to -> new Dependency(ServiceNames.identity(s.getName()), to)))
                .distinct().sorted(Comparator.comparing(Dependency::service).thenComparing(Dependency::dependsOn)).toList();
        var firstObservations = new NamedParameterJdbcTemplate(jdbc).query("""
                select id, service, metric, observed, baseline, window_end from (
                  select a.id, lower(trim(a.service)) as service, a.metric, a.observed, a.baseline, a.window_end,
                    row_number() over(partition by lower(trim(a.service)) order by a.window_end, a.id) as position_in_service
                  from anomalies a where a.id in (select anomaly_id from incident_evidence where incident_id = :incident)
                    and lower(trim(a.service)) in (:services)
                ) ranked where position_in_service = 1 order by window_end, id
                """, Map.of("incident", id, "services", names), (rs, n) -> new Observation(rs.getString(1),
                rs.getString(2), rs.getString(3), rs.getDouble(4), rs.getDouble(5),
                rs.getObject(6, LocalDateTime.class).toInstant(ZoneOffset.UTC)));
        return new Analysis(candidates, related, dependencies, firstObservations);
    }
}
