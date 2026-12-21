package io.sentineliq.api.controller;

import io.sentineliq.config.access.RequiresAccess;
import static io.sentineliq.config.access.RequiresAccess.Capability.*;
import io.sentineliq.api.dto.IncidentDetailDto;
import io.sentineliq.api.dto.IncidentResponseDto;
import io.sentineliq.api.dto.PageResponse;
import io.sentineliq.application.service.IncidentLifecycleService;
import io.sentineliq.domain.model.IncidentStatus;
import io.sentineliq.domain.model.Severity;
import java.security.Principal;
import java.time.Instant;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/incidents")
public class IncidentController {

    private final IncidentLifecycleService incidentLifecycleService;

    public IncidentController(IncidentLifecycleService incidentLifecycleService) {
        this.incidentLifecycleService = incidentLifecycleService;
    }

    @RequiresAccess(READ)
    @GetMapping
    public ResponseEntity<PageResponse<IncidentResponseDto>> getIncidents(
            @RequestParam(required = false) IncidentStatus status,
            @RequestParam(required = false) Severity severity,
            @RequestParam(required = false) String service,
            @RequestParam(defaultValue = "false") boolean active,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {

        if (size < 1) throw new ResponseStatusException(
                HttpStatus.BAD_REQUEST, "size must be positive");
        PageRequest pageRequest = PageRequest.of(Math.max(0, page), Math.min(size, 100), active ? Sort.unsorted() : Sort.by(Sort.Direction.DESC, "startedAt", "id"));
        Page<IncidentResponseDto> results = incidentLifecycleService.getIncidents(status, severity, service, from, to, pageRequest, active, search);
        return ResponseEntity.ok(PageResponse.from(results));
    }

    @RequiresAccess(READ)
    @GetMapping("/{id}")
    public ResponseEntity<IncidentDetailDto> getIncidentById(@PathVariable String id,
            @RequestParam(defaultValue = "0") int evidencePage, @RequestParam(defaultValue = "0") int historyPage) {
        IncidentDetailDto dto = incidentLifecycleService.getIncidentDetail(id, evidencePage, historyPage);
        return ResponseEntity.ok(dto);
    }

    @RequiresAccess(INVESTIGATE)
    @PostMapping("/{id}/acknowledge")
    public ResponseEntity<IncidentDetailDto> acknowledgeIncident(
            @PathVariable String id,
            Principal principal) {
        String actor = actorOf(principal);
        IncidentDetailDto dto = incidentLifecycleService.acknowledgeIncident(id, actor);
        return ResponseEntity.ok(dto);
    }

    @RequiresAccess(INVESTIGATE)
    @PostMapping("/{id}/investigate")
    public ResponseEntity<IncidentDetailDto> investigateIncident(
            @PathVariable String id,
            Principal principal) {
        String actor = actorOf(principal);
        IncidentDetailDto dto = incidentLifecycleService.investigateIncident(id, actor);
        return ResponseEntity.ok(dto);
    }

    @RequiresAccess(RESOLVE)
    @PostMapping("/{id}/resolve")
    public ResponseEntity<IncidentDetailDto> resolveIncident(
            @PathVariable String id,
            Principal principal) {
        String actor = actorOf(principal);
        IncidentDetailDto dto = incidentLifecycleService.resolveIncident(id, actor);
        return ResponseEntity.ok(dto);
    }

    @RequiresAccess(RESOLVE)
    @PostMapping("/{id}/reopen")
    public ResponseEntity<IncidentDetailDto> reopenIncident(
            @PathVariable String id,
            Principal principal) {
        String actor = actorOf(principal);
        IncidentDetailDto dto = incidentLifecycleService.reopenIncident(id, actor);
        return ResponseEntity.ok(dto);
    }

    public record InvestigationNote(IncidentLifecycleService.NoteType type, String text) {}

    @RequiresAccess(INVESTIGATE)
    @PostMapping("/{id}/notes")
    public IncidentDetailDto addNote(@PathVariable String id, @RequestBody InvestigationNote note, Principal principal) {
        return incidentLifecycleService.addNote(id, note.type(), note.text(), actorOf(principal));
    }

    private String actorOf(Principal principal) {
        return principal == null ? "unauthenticated" : principal.getName();
    }
}
