package io.sentineliq.api.controller;

import io.sentineliq.config.access.RequiresAccess;
import static io.sentineliq.config.access.RequiresAccess.Capability.*;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

@Controller
public class ConsoleController {
    @RequiresAccess(READ)
    @GetMapping({"/dashboard", "/incidents", "/incidents/{id}", "/events", "/anomalies",
            "/services", "/services/{name}", "/topology", "/analytics", "/simulator",
            "/system-health", "/settings"})
    public String console() {
        return "forward:/index.html";
    }
}
