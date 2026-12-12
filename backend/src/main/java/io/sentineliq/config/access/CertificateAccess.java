package io.sentineliq.config.access;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.URI;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.Principal;
import java.security.cert.X509Certificate;
import java.util.HexFormat;
import java.util.Map;
import java.util.Set;
import io.sentineliq.config.access.RequiresAccess.Capability;

final class CertificateAccess extends OncePerRequestFilter {
    record Grant(String subject, Set<Capability> permissions) implements Principal {
        Grant {
            if (subject == null || !subject.matches("[A-Za-z0-9][A-Za-z0-9._@-]{0,127}") ||
                    "unauthenticated".equals(subject) || permissions == null || permissions.isEmpty()) {
                throw new IllegalArgumentException("Invalid certificate grant");
            }
            permissions = Set.copyOf(permissions);
        }
        public String getName() { return subject; }
    }

    private final Map<String, Grant> grants;
    private final String origin;

    CertificateAccess(Path grantsFile, String origin) throws IOException {
        URI uri = URI.create(origin);
        if (!"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null ||
                !uri.getPath().isEmpty() || uri.getQuery() != null || uri.getFragment() != null) {
            throw new IllegalArgumentException("Configure the exact HTTPS browser origin");
        }
        this.origin = origin;
        var mapper = new ObjectMapper().enable(JsonParser.Feature.STRICT_DUPLICATE_DETECTION)
                .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);
        grants = Map.copyOf(mapper.readValue(grantsFile.toFile(), new TypeReference<Map<String, Grant>>() {}));
        if (grants.isEmpty() || grants.keySet().stream().anyMatch(fp -> !fp.matches("[a-f0-9]{64}"))) {
            throw new IllegalArgumentException("Expected SHA-256 certificate fingerprints and explicit grants");
        }
    }

    @Override protected boolean shouldNotFilterAsyncDispatch() { return false; }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (localReadiness(request)) {
            chain.doFilter(request, response);
            return;
        }

        response.setHeader("Cache-Control", "no-store");
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader("X-Frame-Options", "DENY");
        response.setHeader("Referrer-Policy", "same-origin");
        if (request.isSecure()) response.setHeader("Strict-Transport-Security", "max-age=31536000");
        if (!request.isSecure() || !(request.getAttribute("jakarta.servlet.request.X509Certificate")
                instanceof X509Certificate[] certs) || certs.length == 0) {
            reject(response, 401);
            return;
        }
        var identity = authenticate(certs[0]);
        if (identity == null) {
            reject(response, 403);
            return;
        }
        String suppliedOrigin = request.getHeader("Origin");
        boolean read = "GET".equals(request.getMethod()) || "HEAD".equals(request.getMethod());
        if ((suppliedOrigin != null && !origin.equals(suppliedOrigin)) ||
                (!read && !"1".equals(request.getHeader("X-SentinelIQ-Request")))) {
            reject(response, 403);
            return;
        }
        chain.doFilter(new HttpServletRequestWrapper(request) {
            @Override public Principal getUserPrincipal() { return identity; }
            @Override public String getRemoteUser() { return identity.subject(); }
        }, response);
    }

    static boolean localReadiness(HttpServletRequest request) {
        return "GET".equals(request.getMethod()) && request.getLocalPort() == 8081
                && "127.0.0.1".equals(request.getLocalAddr()) && "127.0.0.1".equals(request.getRemoteAddr())
                && "/actuator/health/readiness".equals(request.getRequestURI());
    }

    private Grant authenticate(X509Certificate certificate) {
        try {
            certificate.checkValidity();
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(certificate.getEncoded());
            return grants.get(HexFormat.of().formatHex(digest));
        } catch (GeneralSecurityException invalidCertificate) {
            return null;
        }
    }

    static void reject(HttpServletResponse response, int status) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json");
        response.getWriter().write("{\"code\":\"ACCESS_DENIED\",\"message\":\"Access denied\"}");
    }
}
