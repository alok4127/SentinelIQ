package io.sentineliq.api.controller;

import io.sentineliq.config.access.RequiresAccess;
import static io.sentineliq.config.access.RequiresAccess.Capability.*;
import io.sentineliq.api.dto.SimulatorControlDto;
import io.sentineliq.application.service.SimulatorEngine;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/simulator")
public class SimulatorController {

    private final SimulatorEngine simulatorEngine;

    public SimulatorController(SimulatorEngine simulatorEngine) {
        this.simulatorEngine = simulatorEngine;
    }

    @RequiresAccess(OPERATE)
    @PostMapping("/start")
    public ResponseEntity<Map<String, Object>> startSimulator(@RequestBody(required = false) SimulatorControlDto request) {
        String scenario = request != null ? request.getScenario() : "NORMAL";
        Integer rate = request != null ? request.getEventsPerSecond() : 10;
        Integer duration = request != null ? request.getDurationSeconds() : 60;

        Map<String, Object> status = simulatorEngine.startSimulation(scenario, rate, duration);
        return ResponseEntity.ok(status);
    }

    @RequiresAccess(OPERATE)
    @PostMapping("/stop")
    public ResponseEntity<Map<String, Object>> stopSimulator() {
        Map<String, Object> status = simulatorEngine.stopSimulation();
        return ResponseEntity.ok(status);
    }

    @RequiresAccess(OPERATE)
    @GetMapping("/status")
    public ResponseEntity<Map<String, Object>> getSimulatorStatus() {
        return ResponseEntity.ok(simulatorEngine.getStatus());
    }
}
