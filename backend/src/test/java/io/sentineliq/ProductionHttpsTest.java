package io.sentineliq;

import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.web.server.servlet.context.ServletWebServerApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.net.ssl.*;
import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.cert.X509Certificate;
import java.time.*;
import java.util.*;
import java.util.concurrent.TimeUnit;

import static org.awaitility.Awaitility.await;
import static org.junit.jupiter.api.Assertions.*;

/** Real TLS servlet and worker integration using ephemeral keys, port and in-memory H2. */
class ProductionHttpsTest {
    @TempDir Path temp;
    final String password = UUID.randomUUID().toString();
    final ObjectMapper json = new ObjectMapper();

    record Identity(KeyStore keys, X509Certificate certificate) {
        String pin() throws Exception {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(certificate.getEncoded()));
        }
    }

    private Identity identity(String alias, String eku) throws Exception {
        Path file = temp.resolve(alias + ".p12");
        String tool = System.getProperty("os.name").startsWith("Windows") ? "keytool.exe" : "keytool";
        var command = new ProcessBuilder(Path.of(System.getProperty("java.home"), "bin", tool).toString(),
                "-genkeypair", "-storetype", "PKCS12", "-keystore", file.toString(), "-alias", alias,
                "-keyalg", "RSA", "-keysize", "2048", "-dname", "CN=" + alias, "-validity", "2",
                "-ext", "SAN=IP:127.0.0.1", "-ext", "EKU=" + eku, "-storepass:env", "TEST_STORE_PASS");
        command.environment().put("TEST_STORE_PASS", password);
        Path log = temp.resolve(alias + ".log");
        Process process = command.redirectErrorStream(true).redirectOutput(log.toFile()).start();
        if (!process.waitFor(30, TimeUnit.SECONDS)) {
            process.destroyForcibly();
            throw new IOException("Timed out generating ephemeral test identity");
        }
        assertEquals(0, process.exitValue(), () -> "Could not generate " + alias + " fixture");
        KeyStore keys = KeyStore.getInstance(file.toFile(), password.toCharArray());
        return new Identity(keys, (X509Certificate) keys.getCertificate(alias));
    }

    private static String pem(String type, byte[] encoded) {
        return "-----BEGIN " + type + "-----\n" +
                Base64.getMimeEncoder(64, new byte[]{'\n'}).encodeToString(encoded) +
                "\n-----END " + type + "-----\n";
    }

    private HttpClient client(Identity identity, Identity server) throws Exception {
        var trust = KeyStore.getInstance("PKCS12");
        trust.load(null, null);
        trust.setCertificateEntry("server", server.certificate());
        var tm = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        tm.init(trust);
        KeyManager[] keys = new KeyManager[0];
        if (identity != null) {
            var km = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
            km.init(identity.keys(), password.toCharArray());
            keys = km.getKeyManagers();
        }
        var tls = SSLContext.getInstance("TLS");
        tls.init(keys, tm.getTrustManagers(), null);
        return HttpClient.newBuilder().sslContext(tls).connectTimeout(Duration.ofSeconds(5)).build();
    }

    private HttpResponse<String> send(HttpClient client, URI uri, String body, boolean intent) throws Exception {
        var request = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(10));
        if (intent) request.header("X-SentinelIQ-Request", "1");
        if (body != null) request.header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body));
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test void authenticatedHttpAndDurableProcessingShareTheProductionBoundary() throws Exception {
        var server = identity("server", "serverAuth");
        var reader = identity("reader", "clientAuth");
        var operator = identity("operator", "clientAuth");
        var admin = identity("admin", "clientAuth");
        var producer = identity("producer", "clientAuth");
        var files = new HashMap<String, String>();
        files.put("server.pem", pem("CERTIFICATE", server.certificate().getEncoded()));
        files.put("key.pem", pem("PRIVATE KEY", server.keys().getKey("server", password.toCharArray()).getEncoded()));
        files.put("clients.pem", pem("CERTIFICATE", reader.certificate().getEncoded()) + pem("CERTIFICATE", operator.certificate().getEncoded())
                + pem("CERTIFICATE", admin.certificate().getEncoded()) + pem("CERTIFICATE", producer.certificate().getEncoded()));
        files.put("grants.json", json.writeValueAsString(Map.of(reader.pin(), Map.of("subject","reader","role","VIEWER"),
                operator.pin(), Map.of("subject","operator","role","OPERATOR"),
                admin.pin(), Map.of("subject","admin","role","ADMINISTRATOR"),
                producer.pin(), Map.of("subject","producer","permissions",List.of("INGEST")))));
        for (var file : files.entrySet()) Files.writeString(temp.resolve(file.getKey()), file.getValue(), StandardCharsets.US_ASCII);
        try (var app = new SpringApplicationBuilder(SentinelIqApplication.class).run(
                "--spring.profiles.active=prod", "--server.port=0", "--server.address=127.0.0.1", "--management.server.port=-1",
                "--server.ssl.certificate=" + temp.resolve("server.pem").toUri(),
                "--server.ssl.certificate-private-key=" + temp.resolve("key.pem").toUri(),
                "--server.ssl.trust-certificate=" + temp.resolve("clients.pem").toUri(),
                "--sentineliq.security.grants-file=" + temp.resolve("grants.json"), "--sentineliq.security.origin=https://localhost",
                "--sentineliq.cors.allowed-origins=https://localhost",
                "--spring.datasource.url=jdbc:h2:mem:secure_gate;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE",
                "--spring.datasource.driver-class-name=org.h2.Driver", "--spring.datasource.username=sa", "--spring.datasource.password=",
                "--sentineliq.kafka.enabled=false")) {
            var mappings = app.getBean("requestMappingHandlerMapping",
                    org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping.class);
            mappings.getHandlerMethods().values().stream()
                    .filter(handler -> handler.getBeanType().getPackageName().startsWith("io.sentineliq"))
                    .forEach(handler -> assertNotNull(handler.getMethodAnnotation(io.sentineliq.config.access.RequiresAccess.class),
                            () -> "Missing explicit capability on " + handler));
            var base = URI.create("https://127.0.0.1:" + ((ServletWebServerApplicationContext)app).getWebServer().getPort());
            var read = client(reader, server);
            var write = client(producer, server);
            var unsigned = client(null, server);
            assertThrows(IOException.class, () -> send(unsigned, base.resolve("/api/access"), null, false));
            var access = send(read, base.resolve("/api/access"), null, false);
            assertEquals(200, access.statusCode());
            assertEquals("reader", json.readTree(access.body()).path("subject").asString());
            assertEquals("max-age=31536000",access.headers().firstValue("Strict-Transport-Security").orElseThrow());
            assertEquals("no-store",access.headers().firstValue("Cache-Control").orElseThrow());
            assertTrue(access.headers().firstValue("Content-Security-Policy").orElseThrow().contains("frame-ancestors 'none'"));
            assertEquals(403,send(read,base.resolve("/api/system/health"),null,false).statusCode());
            assertEquals(200,send(client(operator,server),base.resolve("/api/system/health"),null,false).statusCode());
            assertEquals(200,send(client(admin,server),base.resolve("/api/system/health"),null,false).statusCode());
            assertTrue(send(client(admin,server),base.resolve("/actuator/health"),null,false).statusCode() >= 400);
            String id = UUID.randomUUID().toString();
            String body = json.writeValueAsString(Map.of("events", List.of(Map.of("eventId", id, "schemaVersion", "1",
                    "occurredAt", Instant.now().toString(), "source", "fixture", "service", "tls-test", "environment", "test",
                    "eventType", "http_request", "message", "fixture observation", "severity", "INFO"))));
            URI ingest = base.resolve("/api/ingest/events");
            assertEquals(403, send(read, ingest, body, true).statusCode());
            assertEquals(403, send(write, ingest, body, false).statusCode());
            assertEquals(403,send(client(operator,server),ingest,body,true).statusCode());
            assertEquals(400,send(write,ingest,"{",true).statusCode());
            var accepted = send(write, ingest, body, true);
            assertEquals(200, accepted.statusCode());
            assertEquals(1, json.readTree(accepted.body()).path("accepted").intValue());
            var db = app.getBean(JdbcTemplate.class);
            assertEquals(1, db.queryForObject("select count(*) from processing_records where event_id=? and stage='INGESTED' and status='SUCCESS'", Integer.class, id));
            await().atMost(Duration.ofSeconds(20)).untilAsserted(() -> assertEquals(1,
                    db.queryForObject("select count(*) from events where event_id=?", Integer.class, id)));
            assertEquals(200, send(read, base.resolve("/api/events/" + id), null, false).statusCode());
            var duplicate = send(write, ingest, body, true);
            assertEquals(200, duplicate.statusCode());
            assertEquals(1, json.readTree(duplicate.body()).path("duplicates").intValue());
            assertEquals(1, db.queryForObject("select count(*) from events where event_id=?", Integer.class, id));
            assertEquals(403, send(write, base.resolve("/api/events/" + id), null, false).statusCode());
            Files.writeString(temp.resolve("grants.json"), json.writeValueAsString(Map.of(
                    admin.pin(), Map.of("subject","admin","role","ADMINISTRATOR"))));
            await().atMost(Duration.ofSeconds(5)).untilAsserted(() ->
                    assertEquals(403, send(read,base.resolve("/api/access"),null,false).statusCode()));
            assertEquals(403,send(write,ingest,body,true).statusCode());
        }
    }
}
