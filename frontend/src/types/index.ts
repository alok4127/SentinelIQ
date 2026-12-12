export type Severity = 'INFO' | 'WARN' | 'ERROR' | 'CRITICAL';

export type IncidentStatus = 'OPEN' | 'ACKNOWLEDGED' | 'INVESTIGATING' | 'RESOLVED';

export type EvidenceType =
  | 'SERVICE_MATCH'
  | 'TRACE_MATCH'
  | 'TEMPORAL_PROXIMITY'
  | 'DEPENDENCY_IMPACT'
  | 'ERROR_SIGNATURE'
  | 'ANOMALY_SEVERITY';

export type HealthStatus = 'HEALTHY' | 'DEGRADED' | 'UNHEALTHY' | 'CRITICAL';

export interface EventEnvelope {
  eventId: string;
  schemaVersion: string;
  occurredAt: string;
  receivedAt?: string;
  source: string;
  service: string;
  environment: string;
  eventType: string;
  severity: Severity;
  traceId?: string;
  requestId?: string;
  hostId?: string;
  message: string;
  attributes?: Record<string, any>;
}

export interface IncidentEvidence {
  id: string;
  incidentId: string;
  eventId?: string;
  anomalyId?: string;
  type: EvidenceType;
  weight: number;
  explanation: string;
  createdAt: string;
}

export interface AuditLog {
  id: number;
  actor: string;
  action: string;
  entity: string;
  entityId: string;
  details?: string;
  createdAt: string;
}

export interface Incident {
  id: string;
  title: string;
  severity: Severity;
  status: IncidentStatus;
  startedAt: string;
  acknowledgedAt?: string;
  resolvedAt?: string;
  summary: string;
  rootCauseHypothesis: string;
  affectedServices: string[];
  evidenceCount?: number;
  updatedAt: string;
}

export interface IncidentDetail extends Incident {
  evidence: IncidentEvidence[];
  auditTrail: AuditLog[];
  relatedEvents: EventEnvelope[];
  relatedAnomalies: Anomaly[];
  moreEvidence: boolean;
  moreHistory: boolean;
  analysis: {
    candidates: { service: string; anomalies: number; events: number; firstWindowEnd: string | null; lastWindowEnd: string | null }[];
    dependencies: { service: string; dependsOn: string }[];
    firstObservations: { id: string; service: string; metric: string; observed: number; baseline: number; windowEnd: string }[];
    related: { id: string; title: string; sharedTraces: number }[];
  };
}

export interface Anomaly {
  id: string;
  service: string;
  metric: string;
  observed: number;
  baseline: number;
  score: number;
  detectorVersion: string;
  thresholdConfig: string;
  windowStart: string;
  windowEnd: string;
  createdAt: string;
}

export interface Service {
  id: string;
  name: string;
  environment: string;
  tier: string;
  description: string;
  dependencies: string[];
  healthStatus: HealthStatus;
  throughputRps: number;
  p50LatencyMs: number | null;
  p95LatencyMs: number | null;
  p99LatencyMs: number | null;
  errorRatePercent: number;
  activeIncidentsCount: number;
  recentAnomaliesCount: number;
  updatedAt: string;
}

export interface AnalyticsOverview {
  latencySamples?: number;
  investigation?: {
    from: string; until: string; incidents: number; anomalies: number; previousIncidents: number; previousAnomalies: number;
    mttaMinutes: number | null; mttrMinutes: number | null; acknowledgedSamples: number; resolvedSamples: number;
    severity: { severity: string; incidents: number; previousIncidents: number }[];
    affected: { service: string; incidents: number }[];
    reliability: { service: string; samples: number; errors: number }[];
  };
  totalEventsCount?: number;
  detectedAnomaliesCount?: number;
  monitoredServicesCount?: number;
  liveEventRateRps: number;
  errorRatePercent: number;
  totalEventsLastHour: number;
  activeIncidentsCount: number;
  criticalIncidentsCount: number;
  avgMttrMinutes: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  p99LatencyMs: number;
  timeSeriesLatency: Array<{ time: string; bucketStart?: string; samples?: number; p50: number; p95: number; p99: number }>;
  timeSeriesVolume: Array<{ time: string; bucketStart?: string; events: number; errors: number }>;
  serviceHealthSummary: Array<{
    service: string;
    tier: string;
    health: string;
    throughput: number;
    errorRate: number;
    p95: number;
  }>;
  incidentFrequencyByDay: Array<{ day: string; incidents: number }>;
}

export interface ComponentHealth {
  status: 'UP' | 'DEGRADED' | 'DOWN' | 'OPTIMIZATION_FALLBACK' | 'IDLE' | 'UNKNOWN';
  details: string;
  latencyMs?: number;
}

export interface SystemHealth {
  status: 'UP' | 'DEGRADED' | 'DOWN';
  timestamp: string;
  backend: ComponentHealth;
  postgresql: ComponentHealth;
  kafka: ComponentHealth;
  redis: ComponentHealth;
  consumers: ComponentHealth;
  detector: ComponentHealth;
  sse: ComponentHealth;
  metrics: Record<string, any>;
}

export interface SimulatorStatus {
  running: boolean;
  scenario: string;
  phase?: 'IDLE' | 'TRAFFIC' | 'BASELINE' | 'FAILURE';
  durationSeconds?: number;
  currentRate: number;
  remainingSeconds: number;
  eventsEmitted: number;
}

export interface SseMessage {
  messageId: number;
  eventId: string;
  type: string;
  timestamp: string;
  payload: Record<string, unknown>;
}
