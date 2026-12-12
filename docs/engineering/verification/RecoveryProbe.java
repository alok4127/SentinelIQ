import java.lang.instrument.Instrumentation;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.Driver;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.Properties;

/** Test-only SQL observer in the JVM that owns the embedded H2 file lock. */
public class RecoveryProbe {
    public static void premain(String phase, Instrumentation instrumentation) {
        Thread observer = new Thread(() -> {
            try {
                Path signal = Path.of("observe-" + phase);
                while (!Files.exists(signal)) Thread.sleep(10);
                String id = Files.readString(signal).trim();
                if (!id.matches("crash-[0-9a-f]{32}")) throw new IllegalArgumentException(id);
                for (Class<?> type : instrumentation.getAllLoadedClasses()) {
                    if (type.getName().equals("org.h2.Driver")) {
                        Driver driver = (Driver) type.getConstructor().newInstance();
                        Properties properties = new Properties();
                        properties.setProperty("user", "sa");
                        properties.setProperty("password", "");
                        try (Connection connection = driver.connect(
                                "jdbc:h2:file:./data/sentineliq;IFEXISTS=TRUE;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE", properties);
                             Statement sql = connection.createStatement()) {
                            if (count(sql, "select case when readonly() then 1 else 0 end") != 0)
                                throw new IllegalStateException("Database reopened read-only");
                            if (phase.equals("pending")) {
                                connection.setAutoCommit(false);
                                Files.writeString(Path.of("armed"), "ready");
                                String query = "select payload from event_outbox where kind='RAW' and completed=false and event_id='" + id + "' for update";
                                while (true) {
                                    try (ResultSet rows = sql.executeQuery(query)) {
                                        if (rows.next() && rows.getString(1).contains("forced termination recovery " + id)) break;
                                    }
                                    Thread.sleep(1);
                                }
                                if (count(sql, "select count(*) from processing_records where stage='INGESTED' and status='SUCCESS' and event_id='" + id + "'") != 1
                                        || count(sql, "select count(*) from events where event_id='" + id + "'") != 0)
                                    throw new AssertionError("Invalid pre-crash state");
                                Files.writeString(Path.of("pending.ok"), "committed payload");
                                // Hold only the test row until the harness terminates this JVM.
                                Thread.sleep(60000);
                            } else {
                                if (count(sql, "select count(*) from events where normalized=true and event_id='" + id + "'") != 1
                                    || count(sql, "select count(*) from processing_records where stage='NORMALIZED' and status='SUCCESS' and event_id='" + id + "'") != 1
                                    || count(sql, "select count(*) from event_outbox where event_id='" + id + "'") != 0
                                    || count(sql, "select count(*) from incidents") != 0)
                                    throw new AssertionError("Invalid recovered state");
                                Files.writeString(Path.of("recovered.ok"), "read-write");
                            }
                        }
                        return;
                    }
                }
                throw new IllegalStateException("H2 driver missing");
            } catch (Throwable e) {
                e.printStackTrace();
                try { Files.writeString(Path.of("probe.error"), e.toString()); }
                catch (Exception ignored) {}
            }
        }, "recovery-test-observer");
        observer.setDaemon(true);
        observer.start();
    }

    private static int count(Statement sql, String query) throws Exception {
        try (ResultSet result = sql.executeQuery(query)) {
            result.next();
            return result.getInt(1);
        }
    }
}
