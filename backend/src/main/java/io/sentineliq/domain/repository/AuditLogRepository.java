package io.sentineliq.domain.repository;

import io.sentineliq.domain.model.AuditLog;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Slice;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface AuditLogRepository extends JpaRepository<AuditLog, Long> {
    Slice<AuditLog> findByEntityAndEntityIdOrderByCreatedAtDescIdDesc(String entity, String entityId, Pageable page);
    Page<AuditLog> findAllByOrderByCreatedAtDesc(Pageable pageable);
}
