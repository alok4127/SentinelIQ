package io.sentineliq.api.controller;

import io.sentineliq.config.access.RequiresAccess;
import static io.sentineliq.config.access.RequiresAccess.Capability.*;
import io.sentineliq.api.dto.AnomalyDto;
import io.sentineliq.api.dto.PageResponse;
import io.sentineliq.domain.model.Anomaly;
import io.sentineliq.domain.repository.AnomalyRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/anomalies")
public class AnomalyController {

    private final AnomalyRepository anomalyRepository;

    public AnomalyController(AnomalyRepository anomalyRepository) {
        this.anomalyRepository = anomalyRepository;
    }

    @RequiresAccess(READ)
    @GetMapping
    public ResponseEntity<PageResponse<AnomalyDto>> getAnomalies(
            @RequestParam(required = false) String service,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size) {

        if (size < 1) throw new org.springframework.web.server.ResponseStatusException(
                org.springframework.http.HttpStatus.BAD_REQUEST, "size must be positive");
        PageRequest pageRequest = PageRequest.of(Math.max(0, page), Math.min(size, 100), Sort.by(Sort.Direction.DESC, "createdAt", "id"));
        Page<Anomaly> records = service == null || service.isBlank() ? anomalyRepository.findAll(pageRequest)
                : anomalyRepository.findByService(service.trim(), pageRequest);
        Page<AnomalyDto> dtos = records.map(this::toDto);
        return ResponseEntity.ok(PageResponse.from(dtos));
    }

    @RequiresAccess(READ)
    @GetMapping("/{id}")
    public ResponseEntity<AnomalyDto> getAnomaly(@PathVariable String id) {
        return ResponseEntity.of(anomalyRepository.findById(id).map(this::toDto));
    }

    private AnomalyDto toDto(Anomaly a) {
        return new AnomalyDto(
                a.getId(), a.getService(), a.getMetric(), a.getObserved(), a.getBaseline(),
                a.getScore(), a.getDetectorVersion(), a.getThresholdConfig(),
                a.getWindowStart(), a.getWindowEnd(), a.getCreatedAt()
        );
    }
}
