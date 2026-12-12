package io.sentineliq.config.access;

import io.sentineliq.config.access.RequiresAccess.Capability;
import java.security.Principal;
import java.util.EnumSet;
import java.util.Set;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class AccessController {
    public record Access(String mode, String subject, Set<Capability> permissions) {}

    @RequiresAccess(Capability.READ)
    @GetMapping("/api/access")
    public Access current(Principal principal) {
        if (principal instanceof CertificateAccess.Grant grant) {
            return new Access("certificate", grant.getName(), grant.permissions());
        }
        return new Access("development", null, EnumSet.allOf(Capability.class));
    }
}
