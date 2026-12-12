package io.sentineliq.api.controller;

import io.sentineliq.config.access.RequiresAccess;
import static io.sentineliq.config.access.RequiresAccess.Capability.*;
import io.sentineliq.api.dto.AnalyticsOverviewDto;
import io.sentineliq.application.service.AnalyticsService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/analytics")
public class AnalyticsController {

    private final AnalyticsService analyticsService;

    public AnalyticsController(AnalyticsService analyticsService) {
        this.analyticsService = analyticsService;
    }

    @RequiresAccess(READ)
    @GetMapping("/overview")
    public ResponseEntity<AnalyticsOverviewDto> getOverview(
            @RequestParam(required = false, defaultValue = "1h") String window) {
        return ResponseEntity.ok(analyticsService.getOverview(window));
    }
}
