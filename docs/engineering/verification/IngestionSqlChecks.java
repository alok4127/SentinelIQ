import io.sentineliq.domain.repository.ProcessingRecordRepository;
import io.sentineliq.domain.repository.ServiceRepository;
import java.util.Collections;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.flywaydb.core.Flyway;
import org.springframework.data.jpa.repository.Query;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;

/** Verifies the production native queries with independent transactions on a disposable H2 database. */
public class IngestionSqlChecks {
    public static void main(String[] args) throws Exception {
        String url = "jdbc:h2:mem:ingestion_sql;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE";
        var data = new DriverManagerDataSource(url, "sa", "");
        try (var keeper = data.getConnection()) {
            Flyway.configure().dataSource(data).locations("classpath:db/migration").load().migrate();
            var tx = new TransactionTemplate(new DataSourceTransactionManager(data));
            var db = new JdbcTemplate(data);
            var named = new NamedParameterJdbcTemplate(data);
            String history = ProcessingRecordRepository.class.getMethod("hasNormalizationHistory", String.class)
                    .getAnnotation(Query.class).value();
            String claim = ProcessingRecordRepository.class.getMethod("claim", String.class, String.class)
                    .getAnnotation(Query.class).value();
            String register = ServiceRepository.class.getMethod("registerDiscovered", String.class, String.class, String.class)
                    .getAnnotation(Query.class).value();
            var legacy = Map.of("id", "legacy");
            require(!named.queryForObject(history, legacy, Boolean.class), "absent history");
            db.update("insert into event_outbox(kind,event_id,routing_key,payload) values ('NORMALIZE','legacy','svc','original')");
            require(named.queryForObject(history, legacy, Boolean.class), "pending legacy history");
            tx.executeWithoutResult(status -> {
                require(named.update(claim, Map.of("id", "legacy", "stage", "INGESTED")) == 1, "receipt repair");
                require(named.queryForObject(history, legacy, Boolean.class), "original work still owns payload");
            });
            require("original".equals(db.queryForObject("select payload from event_outbox where event_id='legacy'", String.class)), "payload preserved");
            tx.executeWithoutResult(status -> {
                db.update("delete from event_outbox where event_id='legacy'");
                named.update(claim, Map.of("id", "legacy", "stage", "NORMALIZED"));
            });
            require(named.queryForObject(history, legacy, Boolean.class), "completed legacy history");
            require(named.update(claim, Map.of("id", "legacy", "stage", "INGESTED")) == 0, "duplicate repaired receipt");
            db.update("insert into processing_records(event_id,stage,status) values ('retry','NORMALIZED','FAILED')");
            require(!named.queryForObject(history, Map.of("id", "retry"), Boolean.class), "failed stage can retry");
            int receipts = race(() -> tx.execute(status -> {
                int won = named.update(claim, Map.of("id", "race", "stage", "INGESTED"));
                if (won == 1) db.update("insert into event_outbox(kind,event_id,routing_key,payload) values ('RAW','race','svc','first')");
                return won;
            }));
            require(receipts == 1 && db.queryForObject("select count(*) from event_outbox where event_id='race'", Integer.class) == 1,
                    "one winning claim and one committed work item");
            int services = race(() -> tx.execute(status -> named.update(register,
                    Map.of("id", "srv-concurrent", "name", "concurrent", "environment", "test"))));
            require(services == 1 && db.queryForObject("select count(*) from services where name='concurrent'", Integer.class) == 1,
                    "one catalog registration");
            require(named.update(register, Map.of("id", "srv-concurrent", "name", "other", "environment", "other")) == 0,
                    "conflicting service ID rejected");
            require("concurrent".equals(db.queryForObject("select name from services where id='srv-concurrent'", String.class)),
                    "existing catalog identity preserved");
        }
    }

    private static int race(Callable<Integer> operation) throws Exception {
        var pool = Executors.newFixedThreadPool(4);
        var barrier = new CyclicBarrier(4);
        try {
            Callable<Integer> concurrent = () -> {
                barrier.await(10, TimeUnit.SECONDS);
                return operation.call();
            };
            int winners = 0;
            for (var future : pool.invokeAll(Collections.nCopies(4, concurrent), 30, TimeUnit.SECONDS)) winners += future.get();
            return winners;
        } finally {
            pool.shutdownNow();
        }
    }

    private static void require(boolean actual, String check) {
        if (!actual) throw new AssertionError(check);
        System.out.println("PASS " + check);
    }
}
