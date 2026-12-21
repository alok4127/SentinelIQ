package io.sentineliq.config.access;

import io.sentineliq.api.controller.IncidentController;
import io.sentineliq.application.service.IncidentLifecycleService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.nio.file.*;
import java.security.MessageDigest;
import java.security.cert.X509Certificate;
import java.util.HexFormat;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class CertificateAccessTest {
    @TempDir Path dir;
    final IncidentLifecycleService lifecycle = mock(IncidentLifecycleService.class);
    final X509Certificate certificate = mock(X509Certificate.class);
    final Path path() { return dir.resolve("grants.json"); }
    String fingerprint;
    @BeforeEach void setup() throws Exception {
        byte[] der = {3, 1, 4};
        when(certificate.getEncoded()).thenReturn(der);
        fingerprint = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(der));
    }

    MockMvc application(String role) throws Exception {
        Files.writeString(path(), "{\"" + fingerprint + "\":{\"subject\":\"sre-7\",\"permissions\":[\"" + role + "\"]}}");
        return MockMvcBuilders.standaloneSetup(new IncidentController(lifecycle), new AccessController())
                .addFilters(new CertificateAccess(path(), "https://console.example"))
                .addInterceptors(new ProductionAccessConfig.CheckCapability()).build();
    }
    MockHttpServletRequestBuilder certificate(MockHttpServletRequestBuilder req) {
        return req.secure(true).requestAttr("jakarta.servlet.request.X509Certificate", new X509Certificate[]{certificate});
    }
    @Test void rolesAreExplicitAndExclusive() {
        var viewer = new CertificateAccess.Grant("viewer", null, CertificateAccess.Role.VIEWER);
        var operator = new CertificateAccess.Grant("operator", null, CertificateAccess.Role.OPERATOR);
        var admin = new CertificateAccess.Grant("admin", null, CertificateAccess.Role.ADMINISTRATOR);
        assertEquals(java.util.Set.of(RequiresAccess.Capability.READ), viewer.permissions());
        assertEquals(java.util.Set.of(RequiresAccess.Capability.READ,RequiresAccess.Capability.OPERATE,
                RequiresAccess.Capability.INVESTIGATE), operator.permissions());
        assertEquals(java.util.EnumSet.allOf(RequiresAccess.Capability.class), admin.permissions());
        assertThrows(IllegalArgumentException.class, () -> new CertificateAccess.Grant("mixed",admin.permissions(),viewer.role()));
    }
    @Test void headerOrCleartextCannotEstablishIdentity() throws Exception {
        var mvc = application("READ");
        mvc.perform(get("/api/access").secure(true).header("X-Forwarded-User", "sre-7")).andExpect(status().isUnauthorized());
        mvc.perform(certificate(get("/api/access")).secure(false)).andExpect(status().isUnauthorized());
        when(certificate.getEncoded()).thenReturn(new byte[]{9});
        mvc.perform(certificate(get("/api/access"))).andExpect(status().isForbidden());
    }
    @Test void readerCanReadOwnPermissionsButCannotAcknowledge() throws Exception {
        var mvc = application("READ");
        mvc.perform(certificate(get("/api/access"))).andExpect(status().isOk())
                .andExpect(jsonPath("$.subject").value("sre-7")).andExpect(jsonPath("$.permissions[0]").value("READ"));
        mvc.perform(certificate(post("/api/incidents/i/acknowledge")).header("X-SentinelIQ-Request","1"))
                .andExpect(status().isForbidden());
        verifyNoInteractions(lifecycle);
    }
    @Test void rejectsCrossOriginAndRequiresExplicitWriteIntent() throws Exception {
        var mvc = application("INVESTIGATE");
        mvc.perform(certificate(post("/api/incidents/i/acknowledge"))).andExpect(status().isForbidden());
        mvc.perform(certificate(post("/api/incidents/i/acknowledge")).header("Origin","https://wrong.example")
                .header("X-SentinelIQ-Request","1")).andExpect(status().isForbidden());
        mvc.perform(certificate(post("/api/incidents/i/resolve")).header("X-SentinelIQ-Request","1")).andExpect(status().isForbidden());
        verifyNoInteractions(lifecycle);
        mvc.perform(certificate(post("/api/incidents/i/acknowledge")).header("Origin","https://console.example")
                .header("X-SentinelIQ-Request","1").contentType("application/json").content("{\"actor\":\"admin\"}"))
                .andExpect(status().isOk());
        verify(lifecycle).acknowledgeIncident("i","sre-7");
    }
    @Test void emptyPolicyOrInsecureBrowserOriginPreventsStartup() throws Exception {
        Files.writeString(path(), "{}");
        assertThrows(IllegalArgumentException.class, () -> new CertificateAccess(path(), "https://console.example"));
        assertThrows(IllegalArgumentException.class, () -> new CertificateAccess(path(), "http://console.example"));
    }
}
