package io.sentineliq.application.service;

import io.sentineliq.domain.model.AuditLog;
import io.sentineliq.domain.repository.AuditLogRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Slice;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuditService {

    private static final Logger log = LoggerFactory.getLogger(AuditService.class);
    private final AuditLogRepository auditLogRepository;

    public AuditService(AuditLogRepository auditLogRepository) {
        this.auditLogRepository = auditLogRepository;
    }

    @Transactional
    public AuditLog record(String actor, String action, String entity, String entityId, String details) {
        // Keep actor and entity details in the access-controlled audit record.
        log.info("AUDIT: action={}", action.replaceAll("[\\r\\n]", "_"));
        AuditLog auditLog = new AuditLog(actor, action, entity, entityId, details);
        return auditLogRepository.save(auditLog);
    }

    @Transactional(readOnly = true)
    public Slice<AuditLog> getHistoryForEntity(String entity, String entityId, Pageable page) {
        return auditLogRepository.findByEntityAndEntityIdOrderByCreatedAtDescIdDesc(entity, entityId, page);
    }
}
