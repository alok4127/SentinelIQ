import { ServiceLinks, metricName } from '../../components/Signals';
import { QueryError } from '../../components/QueryError';
import { formatLatency } from '../../services/formatLatency';
import React from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../services/api';
import { ArrowLeft, Server, Zap, Network } from 'lucide-react';

export const ServiceDetailPage: React.FC = () => {
  const { name } = useParams<{ name: string }>();

  const { data: service, isLoading, isError, refetch } = useQuery({
    queryKey: ['service', name],
    queryFn: () => api.getServiceByName(name!),
    enabled: !!name,
    refetchInterval: 4000,
  });

  const anomalies = useQuery({
    queryKey: ['anomalies', name],
    queryFn: () => api.getAnomalies(0, 15, name),
    enabled: !!name,
    refetchInterval: 4000,
  });

  if (isError && !service) return <QueryError resource="the service" retry={() => void refetch()} />;
  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-text-muted font-mono text-xs gap-3">
        <div className="w-6 h-6 border-2 border-accent-primary border-t-transparent rounded-full animate-spin" />
        <span>Querying service telemetry specifications...</span>
      </div>
    );
  }

  if (!service) {
    return (
      <div className="p-8 text-center text-text-muted font-mono text-xs border border-dashed border-border rounded-xl">
        Microservice specification not found.
      </div>
    );
  }

  const serviceAnomalies = anomalies.data?.content ?? [];

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {isError && <p role="status" className="text-sm text-warning">Refresh failed. Showing the last available data.</p>}
      <div>
        <Link
          to="/services"
          className="inline-flex items-center gap-1.5 text-xs font-mono text-text-muted hover:text-text-primary transition-colors mb-3"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Services
        </Link>
        <ServiceLinks service={service.name}/>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-accent-primary/10 border border-accent-primary/30 flex items-center justify-center text-accent-primary">
              <Server className="w-5 h-5 text-accent-primary" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-text-primary font-mono">{service.name}</h1>
                <span className="text-xs font-mono px-2 py-0.5 rounded bg-raised border border-border text-text-muted">
                  {service.tier}
                </span>
                <span
                  className={`badge ${
                    service.healthStatus === 'HEALTHY'
                      ? 'badge-success'
                      : service.healthStatus === 'DEGRADED'
                      ? 'badge-warning'
                      : 'badge-critical'
                  }`}
                >
                  {service.healthStatus}
                </span>
              </div>
              <p className="text-xs text-text-secondary mt-1">{service.description}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Latency Percentiles Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-surface border border-border">
          <span className="text-xs font-mono text-text-muted uppercase">P50 Latency</span>
          <div className="text-2xl font-bold font-mono text-text-primary mt-1">{formatLatency(service.p50LatencyMs)}</div>
          <span className="text-[11px] text-text-muted font-mono">Median response window</span>
        </div>
        <div className="p-4 rounded-xl bg-surface border border-border">
          <span className="text-xs font-mono text-text-muted uppercase">P95 Latency</span>
          <div className="text-2xl font-bold font-mono text-accent-primary mt-1">{formatLatency(service.p95LatencyMs)}</div>
          <span className="text-[11px] text-text-muted font-mono">SLA boundary target</span>
        </div>
        <div className="p-4 rounded-xl bg-surface border border-border">
          <span className="text-xs font-mono text-text-muted uppercase">P99 Latency</span>
          <div
            className={`text-2xl font-bold font-mono mt-1 ${
              (service.p99LatencyMs ?? 0) > 600 ? 'text-critical' : 'text-text-primary'
            }`}
          >
            {formatLatency(service.p99LatencyMs)}
          </div>
          <span className="text-[11px] text-text-muted font-mono">Peak tail latency</span>
        </div>
        <div className="p-4 rounded-xl bg-surface border border-border">
          <span className="text-xs font-mono text-text-muted uppercase">Throughput</span>
          <div className="text-2xl font-bold font-mono text-text-primary mt-1">{service.throughputRps} eps</div>
          <span className="text-[11px] text-text-muted font-mono">Ingestion rate across replicas</span>
        </div>
      </div>

      {/* Dependencies & Anomaly History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Explicit Downstream Dependencies */}
        <div className="p-5 rounded-xl bg-surface border border-border">
          <div className="flex items-center gap-2 mb-4">
            <Network className="w-4 h-4 text-accent-secondary" />
            <h3 className="font-semibold text-sm text-text-primary">Direct Downstream Dependencies</h3>
          </div>
          <div className="space-y-2">
            {service.dependencies?.length === 0 ? (
              <div className="p-4 rounded-lg bg-raised border border-border text-xs text-text-muted font-mono text-center">
                No downstream dependencies are recorded for this service.
              </div>
            ) : (
              service.dependencies?.map((dep) => (
                <Link
                  key={dep}
                  to={`/services/${encodeURIComponent(dep)}`}
                  className="flex items-center justify-between p-3 rounded-lg bg-raised hover:bg-border/60 border border-border transition-colors text-xs font-mono"
                >
                  <span className="font-bold text-text-primary">{dep}</span>
                  <span className="text-accent-primary hover:underline">Inspect Node →</span>
                </Link>
              ))
            )}
          </div>
        </div>

        {/* Anomalies In Service */}
        <div className="p-5 rounded-xl bg-surface border border-border">
          <div className="flex items-center gap-2 mb-4">
            <Zap className="w-4 h-4 text-warning" />
            <h3 className="font-semibold text-sm text-text-primary">Recent Statistical Anomalies</h3>
          </div>
          <div className="space-y-2">
            {anomalies.isError && anomalies.data && (
              <p role="status" className="text-warning">Anomaly refresh failed. Showing the last available data.</p>
            )}
            {anomalies.isLoading ? (
              <p role="status" className="text-text-muted">Loading recent anomalies…</p>
            ) : anomalies.isError && !anomalies.data ? (
              <QueryError resource="service anomalies" retry={() => void anomalies.refetch()} />
            ) : serviceAnomalies.length === 0 ? (
              <div className="p-4 rounded-lg bg-raised border border-border text-xs text-text-muted font-mono text-center">
                No recent statistical anomalies recorded for {service.name}.
              </div>
            ) : (
              serviceAnomalies.map((anom) => (
                <div
                  key={anom.id}
                  className="p-3 rounded-lg bg-raised border border-border flex items-center justify-between text-xs font-mono"
                >
                  <div>
                    <span className="font-bold text-text-primary"><Link className="underline" to={'/anomalies?id=' + encodeURIComponent(anom.id)}>{metricName(anom.metric)}</Link></span>
                    <span className="text-text-muted block text-[11px]">
                      Observed: <span className="text-critical font-bold">{anom.observed}</span> | Base: {anom.baseline}
                    </span>
                  </div>
                  <span className="badge badge-warning">
                    +{anom.score}σ
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
