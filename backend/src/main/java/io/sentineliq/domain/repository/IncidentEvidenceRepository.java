package io.sentineliq.domain.repository;

import io.sentineliq.domain.model.Anomaly;
import io.sentineliq.domain.model.IncidentEvidence;
import java.util.List;
import java.util.Set;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Slice;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

@Repository
public interface IncidentEvidenceRepository extends JpaRepository<IncidentEvidence, String> {
    Slice<IncidentEvidence> findByIncidentIdOrderByCreatedAtDescIdAsc(
            String incidentId, Pageable page);

    @Query("""
            select distinct e.incident.id from IncidentEvidence e, EventEntity linked, EventEntity incoming
            where incoming.eventId = :eventId and linked.eventId = e.eventId
              and linked.eventId <> incoming.eventId and linked.traceId = incoming.traceId
              and linked.environment = incoming.environment and incoming.traceId = :traceId
            """)
    Set<String> incidentsSharingTrace(String eventId, String traceId);

    @Query("select a from Anomaly a where a.id in :ids order by a.windowEnd, a.id")
    List<Anomaly> linkedAnomalies(Set<String> ids);

    interface IncidentCount { String getId(); long getTotal(); }

    @Query("select e.incident.id as id, count(e) as total from IncidentEvidence e " +
           "where e.incident.id in :ids group by e.incident.id")
    List<IncidentCount> countsForIncidents(List<String> ids);

    long countByIncidentId(String incidentId);
    boolean existsByAnomalyId(String anomalyId);
    boolean existsByIncidentIdAndEventId(String incidentId, String eventId);
    boolean existsByIncidentIdAndAnomalyId(String incidentId, String anomalyId);
}
