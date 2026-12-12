package io.sentineliq.domain.repository;

import io.sentineliq.domain.model.ProcessingRecord;
import io.sentineliq.domain.model.ProcessingStage;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

@Repository
public interface ProcessingRecordRepository extends JpaRepository<ProcessingRecord, Long> {
    @Modifying
    @Query(value = """
            INSERT INTO processing_records(event_id,stage,status)
            VALUES (:id,:stage,'SUCCESS') ON CONFLICT DO NOTHING
            """, nativeQuery = true)
    int claim(@Param("id") String id, @Param("stage") String stage);

    @Modifying
    @Query(value = """
            UPDATE processing_records SET status='SUCCESS', attempt_count=attempt_count+1,
                processed_at=CURRENT_TIMESTAMP,error_message=NULL
            WHERE event_id=:id AND stage=:stage AND status='FAILED'
            """, nativeQuery = true)
    int reclaimFailed(@Param("id") String id, @Param("stage") String stage);

    default boolean claimStage(String eventId, ProcessingStage stage) {
        return claim(eventId, stage.name()) == 1 || reclaimFailed(eventId, stage.name()) == 1;
    }

    @Query(value = """
            select exists (select 1 from event_outbox where kind='NORMALIZE' and event_id=:id)
                or exists (select 1 from processing_records where event_id=:id and stage='NORMALIZED' and status='SUCCESS')
            """, nativeQuery = true)
    boolean hasNormalizationHistory(@Param("id") String eventId);

    // Legacy broker deliveries can have durable normalization work but no INGESTED receipt.
    // Both ingress paths repair that receipt in their transaction and leave the original work intact.
    default boolean claimNewIngestion(String eventId) {
        return claimStage(eventId, ProcessingStage.INGESTED) && !hasNormalizationHistory(eventId);
    }

    Optional<ProcessingRecord> findByEventIdAndStage(String eventId, ProcessingStage stage);
    boolean existsByEventIdAndStage(String eventId, ProcessingStage stage);
    List<ProcessingRecord> findByEventId(String eventId);
}
