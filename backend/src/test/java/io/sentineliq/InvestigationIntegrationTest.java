package io.sentineliq;

import io.sentineliq.application.service.*;
import io.sentineliq.domain.repository.IncidentEvidenceRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:investigation;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE",
        "sentineliq.outbox.initial-delay-ms=3600000" })
@AutoConfigureMockMvc
@Transactional
class InvestigationIntegrationTest {
    @Autowired JdbcTemplate db;
    @Autowired io.sentineliq.domain.correlation.IncidentCorrelationEngine correlation;
    @Autowired io.sentineliq.domain.repository.AnomalyRepository anomalies;
    @Autowired InvestigationMetrics metrics;
    @Autowired io.sentineliq.domain.repository.EventRepository events;
    @Autowired IncidentLifecycleService lifecycle;
    @Autowired IncidentEvidenceRepository evidence;
    @Autowired MockMvc http;
    final Instant start = Instant.parse("2020-01-01T00:00:00Z");

    private void incident(String id, String service) {
        db.update("""
                insert into incidents(id,title,status,severity,started_at,affected_services,summary)
                values (?,?,'OPEN','ERROR',timestamp '2020-01-01 00:00:00',?, 'text includes trace-x')
                """, id, id, "[\"" + service + "\"]");
    }

    private void event(String id, String environment, String time) {
        db.update("""
                insert into events(event_id,service,environment,severity,trace_id,event_type,occurred_at,
                  received_at,source,message,schema_version) values (?,'orders',?,'ERROR','trace-x','request',
                  cast(? as timestamp),current_timestamp,'test','timeout','1')
                """, id, environment, time);
    }

    private void link(String id, String incident, String event, String anomaly) {
        db.update("""
                insert into incident_evidence(id,incident_id,event_id,anomaly_id,type,weight,explanation)
                values (?,?,?,?,'SERVICE_MATCH',0.25,?)
                """, id, incident, event, anomaly, "Recorded reason " + id);
    }

    @Test
    void paginatedListsKeepTheExistingJsonContractOnEmptyAndOutOfRangePages() throws Exception {
        for (String path : List.of("/api/events", "/api/anomalies", "/api/incidents")) {
            http.perform(get(path).param("service", "absent-service").param("page", "2").param("size", "7"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.content").isEmpty())
                    .andExpect(jsonPath("$.number").value(2))
                    .andExpect(jsonPath("$.size").value(7))
                    .andExpect(jsonPath("$.totalElements").value(0))
                    .andExpect(jsonPath("$.totalPages").value(0))
                    .andExpect(jsonPath("$.numberOfElements").value(0))
                    .andExpect(jsonPath("$.first").value(false))
                    .andExpect(jsonPath("$.last").value(true))
                    .andExpect(jsonPath("$.empty").value(true))
                    .andExpect(jsonPath("$.pageable.pageNumber").value(2))
                    .andExpect(jsonPath("$.pageable.pageSize").value(7))
                    .andExpect(jsonPath("$.pageable.offset").value(14))
                    .andExpect(jsonPath("$.pageable.paged").value(true))
                    .andExpect(jsonPath("$.pageable.unpaged").value(false))
                    .andExpect(jsonPath("$.pageable.sort.sorted").value(true))
                    .andExpect(jsonPath("$.sort.empty").value(false))
                    .andExpect(jsonPath("$.sort.unsorted").value(false));
        }
    }

    @Test
    void pageBoundsAreAppliedBeforeBuildingMetadata() throws Exception {
        for (String path : List.of("/api/events", "/api/anomalies", "/api/incidents")) {
            http.perform(get(path).param("page", "-1").param("size", "101"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.number").value(0))
                    .andExpect(jsonPath("$.first").value(true))
                    .andExpect(jsonPath("$.size").value(100))
                    .andExpect(jsonPath("$.pageable.offset").value(0));
            http.perform(get(path).param("size", "0"))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.errorCode").value("API_ERROR"));
        }
    }

    @Test
    void partialEventPageReportsFilteredTotalsAndKeepsEventOrder() throws Exception {
        event("page-a", "prod", "2020-01-01 00:01:00");
        event("page-b", "prod", "2020-01-01 00:02:00");
        event("page-c", "prod", "2020-01-01 00:03:00");
        http.perform(get("/api/events?service=orders&page=1&size=2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].eventId").value("page-a"))
                .andExpect(jsonPath("$.numberOfElements").value(1))
                .andExpect(jsonPath("$.totalElements").value(3))
                .andExpect(jsonPath("$.totalPages").value(2))
                .andExpect(jsonPath("$.pageable.offset").value(2))
                .andExpect(jsonPath("$.empty").value(false))
                .andExpect(jsonPath("$.first").value(false))
                .andExpect(jsonPath("$.last").value(true));
    }

    @Test
    void prioritizesUnresolvedBeforePaginationAndSearchesOutsideFirstPage() throws Exception {
        incident("first", "orders");
        incident("second", "billing");
        incident("third", "orders");
        db.update("update incidents set severity='CRITICAL', status='ACKNOWLEDGED' where id='second'");
        db.update("update incidents set status='RESOLVED' where id='third'");
        http.perform(get("/api/incidents?active=true&size=1")).andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.content[0].id").value("second"))
                .andExpect(jsonPath("$.sort.unsorted").value(true))
                .andExpect(jsonPath("$.pageable.sort.empty").value(true))
                .andExpect(jsonPath("$.totalPages").value(2))
                .andExpect(jsonPath("$.last").value(false));
        http.perform(get("/api/incidents?active=true&search=ORDERS")).andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].id").value("first"));
        http.perform(get("/api/anomalies/absent")).andExpect(status().isNotFound());
    }

    @Test
    void liveTelemetryCountsExcludeFutureEventsAndIncludeWindowStarts() {
        event("before", "test", "2019-12-31 23:59:59");
        event("hour-start", "test", "2020-01-01 00:00:00");
        event("minute-start", "test", "2020-01-01 00:59:00");
        event("at-end", "test", "2020-01-01 01:00:00");
        event("future", "test", "2020-01-01 01:02:00");
        var counts = events.recentCounts(start, start.plusSeconds(3540), start.plusSeconds(3600));
        assertEquals(2, counts.getTotal());
        assertEquals(1, counts.getRecent());
    }

    @Test
    void onlyDistinctPersistedEventsInSameEnvironmentEstablishSharedTrace() {
        incident("i", "orders");
        event("linked", "prod", "2020-01-01 00:01:00");
        event("later", "prod", "2020-01-01 00:02:00");
        event("other-env", "dev", "2020-01-01 00:02:00");
        link("one", "i", "linked", null);
        assertEquals(Set.of("i"), evidence.incidentsSharingTrace("later", "trace-x"));
        assertTrue(evidence.incidentsSharingTrace("later", "trace").isEmpty());
        assertTrue(evidence.incidentsSharingTrace("linked", "trace-x").isEmpty());
        assertTrue(evidence.incidentsSharingTrace("other-env", "trace-x").isEmpty());
        assertTrue(evidence.incidentsSharingTrace("missing", "trace-x").isEmpty());
    }

    @Test
    void distinctObservationsPreserveEachExplanationAndRankActualAnomaliesFirst() {
        incident("i", "orders");
        event("late", "prod", "2020-01-01 00:05:00");
        event("early", "prod", "2020-01-01 00:01:00");
        db.update("""
                insert into anomalies(id,service,metric,observed,baseline,score,detector_version,window_start,window_end)
                values ('a','billing','latency',100,10,4,'v1',timestamp '2020-01-01 00:00:00',timestamp '2020-01-01 00:03:00')
                """);
        link("1", "i", "late", "a"); link("2", "i", "late", "a"); link("3", "i", "early", null);
        db.update("insert into services(id,name,environment,tier,dependencies) values ('orders','orders','prod','one','[\"BILLING\",\"bill\"]')");
        var detail = lifecycle.getIncidentDetail("i");
        assertEquals(List.of(new IncidentIntelligence.Dependency("orders", "billing")), detail.getAnalysis().dependencies());
        assertEquals("a", detail.getAnalysis().firstObservations().get(0).id());
        assertEquals(100d, detail.getAnalysis().firstObservations().get(0).observed());
        assertEquals(3, detail.getEvidence().size());
        assertEquals(List.of("early", "late"), detail.getRelatedEvents().stream().map(e -> e.getEventId()).toList());
        assertEquals(1, detail.getRelatedAnomalies().size());
        var candidates = detail.getAnalysis().candidates();
        assertEquals(List.of("billing", "orders"), candidates.stream().map(IncidentIntelligence.Candidate::service).toList());
        assertEquals(1, candidates.get(0).anomalies());
        assertEquals(2, candidates.get(1).events());
        assertNull(candidates.get(1).firstWindowEnd());
        assertTrue(detail.getAnalysis().related().isEmpty());
    }

    @Test
    void windowMeansUseEligibleSamplesAndExcludeInvalidAndMissingDurations() {
        var empty = metrics.measure(start, start.plusSeconds(3600));
        assertEquals(0, empty.incidents()); assertNull(empty.mttaMinutes()); assertNull(empty.mttrMinutes());
        assertTrue(empty.reliability().isEmpty());
        incident("good", "api"); incident("bad", "api"); incident("open", "web");
        db.update("update incidents set acknowledged_at=timestamp '2020-01-01 00:02:00', resolved_at=timestamp '2020-01-01 00:08:00', status='RESOLVED' where id='good'");
        db.update("update incidents set acknowledged_at=timestamp '2019-12-31 23:59:59' where id='bad'");
        incident("prior", "web");
        db.update("update incidents set started_at=timestamp '2019-12-31 23:59:00' where id='prior'");
        var window = metrics.measure(start, start.plusSeconds(3600));
        assertEquals(1, window.previousIncidents());
        assertEquals(3, window.incidents()); assertEquals(1, window.acknowledgedSamples()); assertEquals(1, window.resolvedSamples());
        assertEquals(2.0, window.mttaMinutes()); assertEquals(8.0, window.mttrMinutes());
        assertEquals(0, window.anomalies());
        assertThrows(IllegalArgumentException.class, () -> metrics.measure(start, start));
    }

    @Test
    void validatesNotesAndIgnoresCallerSuppliedActor() throws Exception {
        incident("i", "orders");
        http.perform(post("/api/incidents/i/notes").contentType("application/json")
                .content("{\"type\":\"HYPOTHESIS\",\"text\":\" \"}")).andExpect(status().isBadRequest());
        http.perform(post("/api/incidents/i/acknowledge").contentType("application/json")
                .content("{\"actor\":\"admin\"}")).andExpect(status().isOk());
        assertEquals("unauthenticated", db.queryForObject("select actor from audit_logs where entity_id='i'", String.class));
        http.perform(post("/api/incidents/i/notes").principal(() -> "verified-user").contentType("application/json")
                .content("{\"type\":\"RESOLUTION_SUMMARY\",\"text\":\"Reverted rollout\"}")).andExpect(status().isOk());
        assertEquals("verified-user", db.queryForObject("select actor from audit_logs where action='NOTE_RESOLUTION_SUMMARY'", String.class));
        http.perform(post("/api/incidents/i/investigate")).andExpect(status().isOk());
        http.perform(post("/api/incidents/i/resolve")).andExpect(status().isOk());
        http.perform(post("/api/incidents/i/notes").contentType("application/json")
                .content("{\"type\":\"POST_INCIDENT_REVIEW\",\"text\":\"Verified correction\"}"))
                .andExpect(status().isOk());
        http.perform(post("/api/incidents/i/reopen")).andExpect(status().isOk());
        assertEquals(1, db.queryForObject("select count(*) from audit_logs where action='NOTE_POST_INCIDENT_REVIEW'", Integer.class));
        http.perform(get("/api/analytics/overview").param("window", "unknown")).andExpect(status().isBadRequest());
        http.perform(get("/api/incidents/i").param("historyPage","-1")).andExpect(status().isBadRequest());
    }

    @Test
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    void concurrentSignalsOnOneServiceCommitOneIncidentAndRetainBothAnomalies() throws Exception {
        Instant now = Instant.now();
        var signals = List.of("concurrent-a", "concurrent-b").stream().map(id ->
                new io.sentineliq.domain.model.Anomaly(id, "isolated-concurrent", "latency", 12d, 3d, 2d,
                        "v1", "{}", now.minusSeconds(60), now)).toList();
        anomalies.saveAll(signals);
        var startTogether = new java.util.concurrent.CyclicBarrier(2);
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            var futures = signals.stream().map(signal -> pool.submit(() -> {
                startTogether.await(5, java.util.concurrent.TimeUnit.SECONDS);
                correlation.correlateAnomaly(signal, null);
                return signal.getId();
            })).toList();
            for (var future : futures) future.get(15, java.util.concurrent.TimeUnit.SECONDS);
            assertEquals(1, db.queryForObject("select count(distinct incident_id) from incident_evidence where anomaly_id in ('concurrent-a','concurrent-b')", Integer.class));
            assertEquals(2, db.queryForObject("select count(distinct anomaly_id) from incident_evidence where anomaly_id in ('concurrent-a','concurrent-b')", Integer.class));
        } finally {
            pool.shutdownNow();
        }
    }
}
