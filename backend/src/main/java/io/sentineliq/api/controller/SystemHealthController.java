package io.sentineliq.api.controller;

import io.sentineliq.config.access.RequiresAccess;
import static io.sentineliq.config.access.RequiresAccess.Capability.*;
import io.sentineliq.api.dto.SystemHealthDto;
import io.sentineliq.application.service.SystemHealthService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/system")
public class SystemHealthController {

    private final SystemHealthService systemHealthService;

    public SystemHealthController(SystemHealthService systemHealthService) {
        this.systemHealthService = systemHealthService;
    }

    @RequiresAccess(OPERATE)
    @GetMapping("/health")
    public ResponseEntity<SystemHealthDto> getHealth() {
        return ResponseEntity.ok(systemHealthService.getHealth());
    }
}
