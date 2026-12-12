package io.sentineliq.api.controller;

import io.sentineliq.config.access.RequiresAccess;
import static io.sentineliq.config.access.RequiresAccess.Capability.*;
import io.sentineliq.api.dto.ServiceDto;
import io.sentineliq.application.service.ServiceCatalogService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/services")
public class ServiceCatalogController {

    private final ServiceCatalogService serviceCatalogService;

    public ServiceCatalogController(ServiceCatalogService serviceCatalogService) {
        this.serviceCatalogService = serviceCatalogService;
    }

    @RequiresAccess(READ)
    @GetMapping
    public ResponseEntity<List<ServiceDto>> getAllServices() {
        return ResponseEntity.ok(serviceCatalogService.getAllServices());
    }

    @RequiresAccess(READ)
    @GetMapping("/{name}")
    public ResponseEntity<ServiceDto> getServiceByName(@PathVariable String name) {
        return ResponseEntity.ok(serviceCatalogService.getServiceByName(name));
    }
}
