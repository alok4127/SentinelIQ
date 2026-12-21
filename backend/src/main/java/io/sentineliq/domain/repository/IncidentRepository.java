package io.sentineliq.domain.repository;

import io.sentineliq.domain.model.Incident;
import io.sentineliq.domain.model.IncidentStatus;
import io.sentineliq.domain.model.Severity;
import jakarta.persistence.LockModeType;
import jakarta.persistence.QueryHint;
import jakarta.persistence.criteria.Predicate;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Locale;
import java.util.List;
import java.util.Optional;
import java.util.stream.Stream;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.jpa.repository.QueryHints;
import org.springframework.stereotype.Repository;

@Repository
public interface IncidentRepository extends JpaRepository<Incident, String>, JpaSpecificationExecutor<Incident> {

    default Page<Incident> findFiltered(IncidentStatus status, Severity severity, String service,
            Instant fromTime, Instant toTime, Pageable pageable) {
        return findFiltered(status, severity, service, fromTime, toTime, pageable, false, null);
    }

    default Page<Incident> findFiltered(IncidentStatus status, Severity severity, String service,
            Instant fromTime, Instant toTime, Pageable pageable, boolean active, String search) {
        Specification<Incident> filters = (incident, query, cb) -> {
            var conditions = new ArrayList<Predicate>();
            if (active) {
                conditions.add(cb.notEqual(incident.get("status"), IncidentStatus.RESOLVED));
                if (query.getResultType() != Long.class) {
                    var priority = cb.<Integer>selectCase()
                            .when(cb.equal(incident.get("severity"), Severity.CRITICAL), 0)
                            .when(cb.equal(incident.get("severity"), Severity.ERROR), 1)
                            .when(cb.equal(incident.get("severity"), Severity.WARN), 2).otherwise(3);
                    query.orderBy(cb.asc(priority), cb.asc(incident.get("startedAt")), cb.asc(incident.get("id")));
                }
            }
            if (search != null && !search.isBlank()) {
                String term = search.trim().toLowerCase(Locale.ROOT);
                conditions.add(cb.or(cb.gt(cb.locate(cb.lower(incident.get("id")), term), 0),
                        cb.gt(cb.locate(cb.lower(incident.get("title")), term), 0),
                        cb.gt(cb.locate(cb.lower(incident.get("summary")), term), 0),
                        cb.gt(cb.locate(cb.lower(incident.get("affectedServices")), term), 0)));
            }
            if (status != null) conditions.add(cb.equal(incident.get("status"), status));
            if (severity != null) conditions.add(cb.equal(incident.get("severity"), severity));
            if (service != null) {
                String member = '"' + service.trim().toLowerCase(Locale.ROOT) + '"';
                conditions.add(cb.gt(cb.locate(cb.lower(incident.get("affectedServices")), member), 0));
            }
            if (fromTime != null) conditions.add(cb.greaterThanOrEqualTo(incident.get("startedAt"), fromTime));
            if (toTime != null) conditions.add(cb.lessThanOrEqualTo(incident.get("startedAt"), toTime));
            return cb.and(conditions.toArray(Predicate[]::new));
        };
        return findAll(filters, pageable);
    }

    default Page<Incident> findFiltered(IncidentStatus status, Severity severity, Pageable pageable) {
        return findFiltered(status, severity, null, null, null, pageable);
    }

    List<Incident> findByStatus(IncidentStatus status);

    List<Incident> findByStatusNot(IncidentStatus status);

    List<Incident> findByStartedAtAfterOrderByStartedAtDesc(Instant afterTime);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select i from Incident i where i.id = :id")
    Optional<Incident> lockForUpdate(String id);

    @Query(value = """
            select avg(extract(epoch from resolved_at) - extract(epoch from started_at))/60.0
            from incidents where status = 'RESOLVED' and resolved_at >= started_at
            """, nativeQuery = true)
    Double meanResolutionMinutes();

    long countByStartedAtGreaterThanEqualAndStartedAtLessThan(Instant start, Instant end);

    @Query(value = "select id from correlation_mutex where id = 1 for update", nativeQuery = true)
    int lockCorrelationDecision();

    interface ActiveIncident {
        String getId();
        Instant getStartedAt();
        String getAffectedServices();
    }

    @Query("select i.id as id, i.startedAt as startedAt, i.affectedServices as affectedServices " +
           "from Incident i where i.status <> :resolved order by i.startedAt desc, i.id")
    @QueryHints(@QueryHint(name = "org.hibernate.fetchSize", value = "128"))
    Stream<ActiveIncident> activeForCorrelation(IncidentStatus resolved);

    long countByStatus(IncidentStatus status);

    long countBySeverityAndStatusNot(Severity severity, IncidentStatus status);
}
