package io.sentineliq.config.access;

import tools.jackson.core.StreamReadFeature;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;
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
    enum Role { VIEWER, OPERATOR, ADMINISTRATOR }
    record Grant(String subject, Set<Capability> permissions, Role role) implements Principal {
        Grant(String subject, Set<Capability> permissions) { this(subject, permissions, null); }
        Grant {
            if (role != null) {
                if (permissions != null) throw new IllegalArgumentException("Choose either role or explicit permissions");
                permissions = switch (role) {
                    case VIEWER -> Set.of(Capability.READ);
                    case OPERATOR -> Set.of(Capability.READ, Capability.INVESTIGATE, Capability.OPERATE);
                    case ADMINISTRATOR -> java.util.EnumSet.allOf(Capability.class);
                };
            }
            if (subject == null || !subject.matches("[A-Za-z0-9][A-Za-z0-9._@-]{0,127}") ||
                    "unauthenticated".equals(subject) || permissions == null || permissions.isEmpty()) {
                throw new IllegalArgumentException("Invalid certificate grant");
            }
            permissions = Set.copyOf(permissions);
        }
        public String getName() { return subject; }
    }

    private final Path file;
    private volatile Map<String, Grant> grants;
    private long checked;
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(CertificateAccess.class);
    private record Window(long start, int count) {}
    private final java.util.concurrent.ConcurrentHashMap<String, Window> windows = new java.util.concurrent.ConcurrentHashMap<>();

    private synchronized Map<String, Grant> current() {
        long now = System.nanoTime();
        if (now - checked >= 1_000_000_000L) {
            try {
                var next = read(file);
                if (!next.equals(grants)) log.info("AUDIT certificate grants updated");
                grants = next;
            } catch (IOException | RuntimeException invalid) {
                if (!grants.isEmpty()) log.error("ALERT certificate grants unavailable");
                grants = Map.of();
            }
            checked = now;
        }
        return grants;
    }
    boolean ready() { return !current().isEmpty(); }
    private final String origin;

    CertificateAccess(Path grantsFile, String origin) throws IOException {
        URI uri = URI.create(origin);
        if (!"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null ||
                !uri.getPath().isEmpty() || uri.getQuery() != null || uri.getFragment() != null) {
            throw new IllegalArgumentException("Configure the exact HTTPS browser origin");
        }
        this.origin = origin;
        file = grantsFile;
        grants = read(file);
        checked = System.nanoTime();
    }

    private static Map<String, Grant> read(Path grantsFile) throws IOException {
        var mapper = JsonMapper.builder().enable(tools.jackson.databind.cfg.EnumFeature.FAIL_ON_NUMBERS_FOR_ENUMS).enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
                .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS).build();
        Map<String, Grant> grants = Map.copyOf(mapper.readValue(grantsFile.toFile(), new TypeReference<Map<String, Grant>>() {}));
        if (grants.isEmpty() || grants.keySet().stream().anyMatch(fp -> !fp.matches("[a-f0-9]{64}"))) {
            throw new IllegalArgumentException("Expected SHA-256 certificate fingerprints and explicit grants");
        }
        return grants;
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
        request.setAttribute("sentineliq.streamLease", (java.util.function.BooleanSupplier)
                () -> identity.equals(authenticate(certs[0])));
        if (io.sentineliq.config.IngestionBodyLimitFilter.ingestion(request)) {
            if (!identity.permissions().contains(Capability.INGEST)) {
                reject(response, 403);
                return;
            }
            long now = System.nanoTime();
            Window window = windows.compute(identity.subject(), (s, old) ->
                    old == null || now - old.start() >= 60_000_000_000L ? new Window(now, 1)
                            : new Window(old.start(), Math.min(121, old.count()+1)));
            if (window.count() > 120) {
                response.setHeader("Retry-After", "60");
                reject(response, 429);
                return;
            }
        }
        boolean completed = false;
        try {
            chain.doFilter(new HttpServletRequestWrapper(request) {
            @Override public Principal getUserPrincipal() { return identity; }
            @Override public String getRemoteUser() { return identity.subject(); }
            }, response);
            completed = true;
        } finally {
            if (!read) log.info("AUDIT mutation actor={} route={} requestId={} status={}", identity.subject(),
                    request.getAttribute(org.springframework.web.servlet.HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE),
                    request.getAttribute("requestId"), completed ? response.getStatus() : 500);
        }
    }

    static boolean localReadiness(HttpServletRequest request) {
        return "GET".equals(request.getMethod()) && request.getLocalPort() == 8081
                && "127.0.0.1".equals(request.getLocalAddr()) && "127.0.0.1".equals(request.getRemoteAddr())
                && Set.of("/actuator/health/readiness", "/actuator/health/liveness").contains(request.getRequestURI());
    }

    private Grant authenticate(X509Certificate certificate) {
        try {
            certificate.checkValidity();
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(certificate.getEncoded());
            return current().get(HexFormat.of().formatHex(digest));
        } catch (GeneralSecurityException invalidCertificate) {
            return null;
        }
    }

    static void reject(HttpServletResponse response, int status) throws IOException {
        log.warn("AUDIT access rejected status={} requestId={}", status, response.getHeader("X-Request-ID"));
        response.setStatus(status);
        response.setContentType("application/json");
        response.getWriter().write("{\"code\":\"ACCESS_DENIED\",\"message\":\"Access denied\"}");
    }
}
