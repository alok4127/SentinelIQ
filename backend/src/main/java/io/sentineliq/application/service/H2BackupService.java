package io.sentineliq.application.service;

import java.nio.file.*;
import java.sql.Connection;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.context.annotation.Profile;

@Component
@Profile("local")
public class H2BackupService {
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(H2BackupService.class);
    private final DataSource source;
    private final Path directory;
    public H2BackupService(DataSource source, @Value("${sentineliq.backup.directory:./backups}") String directory) {
        this.source = source;
        this.directory = Path.of(directory);
    }
    @Scheduled(initialDelay = 60000, fixedDelayString = "${sentineliq.backup.interval-ms:3600000}")
    public void run() {
        try (var conn = source.getConnection()) {
            if (!conn.getMetaData().getURL().startsWith("jdbc:h2:file:")) return;
            backup(conn, directory);
            log.info("Local database backup completed");
        } catch (Exception failure) {
            log.error("ALERT local database backup failed type={}", failure.getClass().getSimpleName());
        }
    }
    public static Path backup(Connection conn, Path directory) throws Exception {
        if (!conn.getMetaData().getURL().startsWith("jdbc:h2:file:"))
            throw new IllegalArgumentException("Only embedded H2 files can be backed up here");
        Path folder = Files.createDirectories(directory.toAbsolutePath());
        String name = "sentineliq-" + System.currentTimeMillis() + "-" + UUID.randomUUID();
        Path archive = folder.resolve(name + ".zip");
        Path partial = folder.resolve(name + ".partial");
        try (var statement = conn.prepareStatement("BACKUP TO ?")) {
            statement.setString(1, partial.toString());
            statement.execute();
            try (var zip = new java.util.zip.ZipFile(partial.toFile())) {
                if (zip.stream().noneMatch(e -> e.getName().endsWith(".mv.db") && e.getSize() > 0))
                    throw new java.io.IOException("Incomplete backup");
            }
            return Files.move(partial, archive, StandardCopyOption.ATOMIC_MOVE);
        } finally {
            Files.deleteIfExists(partial);
        }
    }
}
