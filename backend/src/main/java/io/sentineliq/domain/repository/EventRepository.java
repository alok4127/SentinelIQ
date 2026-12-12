package io.sentineliq.domain.repository;

import io.sentineliq.domain.model.EventEntity;
import io.sentineliq.domain.model.Severity;
import jakarta.persistence.QueryHint;
import jakarta.persistence.criteria.Predicate;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Locale;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.jpa.repository.QueryHints;
import org.springframework.stereotype.Repository;

@Repository
public interface EventRepository extends JpaRepository<EventEntity, String>, JpaSpecificationExecutor<EventEntity> {

    default Page<EventEntity> findFiltered(String service, Severity severity, String eventType,
            String search, Instant fromTime, Instant toTime, Pageable pageable) {
        // Omit absent filters so PostgreSQL never has to infer a null parameter's type.
        Specification<EventEntity> filters = (event, query, cb) -> {
            var conditions = new ArrayList<Predicate>();
            if (service != null) conditions.add(cb.equal(event.get("service"), service));
            if (severity != null) conditions.add(cb.equal(event.get("severity"), severity));
            if (eventType != null) conditions.add(cb.equal(event.get("eventType"), eventType));
            if (fromTime != null) conditions.add(cb.greaterThanOrEqualTo(event.get("occurredAt"), fromTime));
            if (toTime != null) conditions.add(cb.lessThanOrEqualTo(event.get("occurredAt"), toTime));
            if (search != null) {
                String pattern = "%" + search.toLowerCase(Locale.ROOT) + "%";
                conditions.add(cb.or(
                        cb.like(cb.lower(event.get("traceId")), pattern),
                        cb.like(cb.lower(event.get("eventId")), pattern),
                        cb.like(cb.lower(event.get("message")), pattern)));
            }
            return cb.and(conditions.toArray(Predicate[]::new));
        };
        return findAll(filters, pageable);
    }

    default Page<EventEntity> findFiltered(String service, Severity severity, Instant fromTime, Instant toTime, Pageable pageable) {
        return findFiltered(service, severity, null, null, fromTime, toTime, pageable);
    }

    List<EventEntity> findByOccurredAtAfterOrderByOccurredAtAsc(Instant afterTime);

    List<EventEntity> findByTraceIdOrderByOccurredAtAsc(String traceId);

    List<EventEntity> findByServiceAndOccurredAtBetweenOrderByOccurredAtAsc(
            String service, Instant start, Instant end
    );

    interface WindowSample {
        String getService();
        Instant getOccurredAt();
        Severity getSeverity();
        String getAttributes();
    }
    @Query("select e.service as service, e.occurredAt as occurredAt, e.severity as severity, e.attributes as attributes from EventEntity e " +
           "where e.occurredAt >= :start and e.occurredAt < :end")
    @QueryHints(@QueryHint(name = "org.hibernate.fetchSize", value = "256"))
    Stream<WindowSample> windowSamples(Instant start, Instant end);

    @Query("select e.service as service, e.occurredAt as occurredAt, e.severity as severity, e.attributes as attributes from EventEntity e " +
           "where e.occurredAt >= :start and e.occurredAt < :end and e.service in :services")
    @QueryHints(@QueryHint(name = "org.hibernate.fetchSize", value = "256"))
    Stream<WindowSample> serviceSamples(Instant start, Instant end, Set<String> services);

    interface RecentCounts {
        long getTotal();
        long getRecent();
    }

    @Query(value = """
            select count(*) as total, count(case when occurred_at >= :minuteStart then 1 end) as recent
            from events where occurred_at >= :hourStart and occurred_at < :until
            """, nativeQuery = true)
    RecentCounts recentCounts(Instant hourStart, Instant minuteStart, Instant until);

    long countBySeverityAndOccurredAtAfter(Severity severity, Instant afterTime);
}
