import java.nio.file.*;
import java.nio.channels.FileChannel;

/** No database connection, no changes to the existing database. */
class CheckLocalStorage {
    public static void main(String[] args) throws Exception {
        Path dir = Files.createDirectories(Path.of("data"));
        Path db = dir.resolve("sentineliq.mv.db");
        if (!Files.isWritable(dir) || (!Files.notExists(db) && !Files.isWritable(db)))
            throw new IllegalStateException("Java cannot write to the database location.");
        Path test = Files.createTempFile(dir, "siq-check-", ".tmp");
        try (var channel = FileChannel.open(test, StandardOpenOption.WRITE);
             var lock = channel.tryLock()) {
            if (lock == null || !Files.isWritable(test))
                throw new IllegalStateException("Local file locking or write access unavailable.");
        } finally {
            Files.deleteIfExists(test);
        }
    }
}
