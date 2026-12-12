-- Usage: psql -X -v ON_ERROR_STOP=1 -d sentineliq_verification -f postgres-migrations.sql
-- The operator must provision a new, empty, disposable database of the specified name.
\set ON_ERROR_STOP on
BEGIN;
DO $guard$
BEGIN
    IF current_database() <> 'sentineliq_verification'
       OR EXISTS (SELECT FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema')
                  AND schemaname NOT LIKE 'pg_toast%') THEN
        RAISE EXCEPTION 'Requires an empty disposable sentineliq_verification database';
    END IF;
END $guard$;
CREATE SCHEMA phase5_verification;
SET LOCAL search_path TO phase5_verification;
\ir ../../../backend/src/main/resources/db/migration/V1__init_schema.sql
\ir ../../../backend/src/main/resources/db/migration/V2__event_outbox.sql
\ir ../../../backend/src/main/resources/db/migration/V3__service_anomaly_pagination.sql

\ir ../../../backend/src/main/resources/db/migration/V4__investigation_lookup.sql
DO $investigation$
BEGIN
    IF (SELECT COUNT(*) FROM correlation_mutex WHERE id=1) <> 1 OR
       to_regclass('idx_evidence_anomaly') IS NULL OR to_regclass('idx_evidence_event_incident') IS NULL OR
       to_regclass('idx_evidence_incident_time') IS NULL OR to_regclass('idx_audit_history') IS NULL THEN
        RAISE EXCEPTION 'Investigation migration incomplete';
    END IF;
END $investigation$;

DO $checks$
DECLARE
    columns text[];
    page_ids text[];
BEGIN
    SELECT array_agg(pg_get_indexdef(i.indexrelid, k, true) ORDER BY k)
      INTO columns FROM pg_index i CROSS JOIN generate_series(1,3) k
     WHERE i.indexrelid = 'idx_anomalies_service_time'::regclass AND i.indrelid = 'anomalies'::regclass;
    IF columns IS DISTINCT FROM ARRAY['service','created_at','id'] THEN
        RAISE EXCEPTION 'Unexpected service lookup index columns: %', columns;
    END IF;
    INSERT INTO anomalies(id,service,metric,observed,baseline,score,detector_version,window_start,window_end,created_at)
    SELECT id,service,'latency',1,1,1,'probe',now(),now(),ts::timestamp
    FROM (VALUES ('a','api','2025-02-01'),('b','api','2025-02-01'),('c','api','2025-01-01'),
                 ('d','other','2025-03-01')) AS fixture(id,service,ts);
    SELECT array_agg(id ORDER BY created_at DESC,id DESC) INTO page_ids FROM
        (SELECT id,created_at FROM anomalies WHERE service='api' ORDER BY created_at DESC,id DESC LIMIT 2 OFFSET 1) page;
    IF page_ids IS DISTINCT FROM ARRAY['a','c'] THEN RAISE EXCEPTION 'Wrong page: %',page_ids; END IF;
END $checks$;
SAVEPOINT receipt_probe;
INSERT INTO processing_records(event_id,stage,status) VALUES ('phase5','INGESTED','SUCCESS');
ROLLBACK TO receipt_probe;
DO $rollback$
BEGIN
    IF EXISTS (SELECT FROM processing_records WHERE event_id='phase5') THEN RAISE EXCEPTION 'Receipt survived rollback'; END IF;
END $rollback$;
ROLLBACK;
