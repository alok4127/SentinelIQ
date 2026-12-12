CREATE INDEX IF NOT EXISTS idx_evidence_event_incident ON incident_evidence(event_id, incident_id);
CREATE INDEX IF NOT EXISTS idx_evidence_incident_time ON incident_evidence(incident_id, created_at DESC, id);
CREATE INDEX IF NOT EXISTS idx_audit_history ON audit_logs(entity, entity_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_evidence_anomaly ON incident_evidence(anomaly_id);
CREATE TABLE correlation_mutex (id INTEGER PRIMARY KEY);
INSERT INTO correlation_mutex (id) VALUES (1);
