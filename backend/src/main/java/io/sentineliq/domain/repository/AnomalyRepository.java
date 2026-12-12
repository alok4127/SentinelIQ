package io.sentineliq.domain.repository;

import io.sentineliq.domain.model.Anomaly;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

@Repository
public interface AnomalyRepository extends JpaRepository<Anomaly, String> {
    Page<Anomaly> findByService(String service, Pageable pageable);
    List<Anomaly> findTop50ByOrderByCreatedAtDesc();
    Page<Anomaly> findAllByOrderByCreatedAtDesc(Pageable pageable);
    List<Anomaly> findByServiceAndCreatedAtAfter(String service, Instant afterTime);
    List<Anomaly> findByCreatedAtAfter(Instant afterTime);
    interface ServiceCount { String getService(); int getTotal(); }
    @Query("select a.service as service, count(a) as total from Anomaly a " +
            "where a.createdAt >= :start and a.createdAt < :end and a.service in :services group by a.service")
    List<ServiceCount> catalogCounts(Instant start, Instant end, Set<String> services);

    long countByCreatedAtAfter(Instant afterTime);
}
